import { beforeEach, describe, expect, it, vi } from "vitest";
import { addToOrder, ensureOrder } from "@/components/pedido/orden";
import { suggestWeeks } from "@/components/horarios/sugerir";
import { ACCIONES } from "../acciones";
import type { Ctx } from "../tipos";
import { dbFalsa } from "./db-falsa";

vi.mock("@/components/horarios/sugerir", async (o) => ({ ...(await o<typeof import("@/components/horarios/sugerir")>()), suggestWeeks: vi.fn() }));
vi.mock("@/components/pedido/orden", () => ({ ensureOrder: vi.fn(), addToOrder: vi.fn() }));

const armar = (resp: Parameters<typeof dbFalsa>[0]) => {
  const db = dbFalsa(resp);
  const ctx = {
    tenant: { restaurant: { id: "r1", settings: { timezone: "America/Mexico_City", closed_weekdays: [1] } }, membership: { display_name: "Andrés" } },
    db,
    hoy: "2026-11-26",
  } as unknown as Ctx;
  return { db, ctx };
};
const llamo = (db: ReturnType<typeof dbFalsa>, m: string) => db.llamadas.filter((l) => l.metodo === m);
const sug = vi.mocked(suggestWeeks);

beforeEach(() => vi.resetAllMocks());

describe("turno", () => {
  it("turno en día cerrado", async () => {
    const { ctx } = armar({ staff: { data: [{ id: "s1", name: "Ana" }] } });
    expect(await ACCIONES.turno.proponer(ctx, { operacion: "poner", persona: "Ana", dia: "2026-11-30", entra: "14:00", sale: "23:00" })).toEqual({ ok: false, mensaje: "Ese día está cerrado." });
  });

  it("turno a quien ya no trabaja", async () => {
    const { ctx } = armar({ staff: { data: [] } });
    const r = await ACCIONES.turno.proponer(ctx, { operacion: "poner", persona: "Edras", dia: "2026-12-01", entra: "14:00", sale: "23:00" });
    expect(r.ok).toBe(false);
  });

  it("turno poner", async () => {
    const { db, ctx } = armar({ staff: { data: [{ id: "s1", name: "Ana" }] }, shifts: { data: [{ staff_id: "s1" }] } });
    const r = await ACCIONES.turno.proponer(ctx, { operacion: "poner", persona: "ana", dia: "2026-12-01", entra: "14:00", sale: "23:00" });
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.propuesta.datos).toEqual({ staff_id: "s1", day: "2026-12-01", starts_at: "14:00", ends_at: "23:00" });
    expect(await ACCIONES.turno.ejecutar(ctx, r.propuesta.datos)).toEqual({ ok: true });
    const [fila, opc] = llamo(db, "upsert")[0].args;
    expect(fila).toEqual({ restaurant_id: "r1", staff_id: "s1", day: "2026-12-01", starts_at: "14:00", ends_at: "23:00" });
    expect(opc).toEqual({ onConflict: "restaurant_id,staff_id,day" });
  });

  it("turno poner sin hora de salida usa entrada + 8 h, y null es al cierre", async () => {
    const { ctx } = armar({ staff: { data: [{ id: "s1", name: "Ana" }] } });
    const base = { operacion: "poner", persona: "Ana", dia: "2026-12-01", entra: "14:00" };
    const a = await ACCIONES.turno.proponer(ctx, base);
    const b = await ACCIONES.turno.proponer(ctx, { ...base, sale: null });
    expect(a.ok && a.propuesta.datos.ends_at).toBe("22:00");
    expect(b.ok && b.propuesta.datos.ends_at).toBe(null);
  });

  it("turno quitar", async () => {
    const a = armar({ shifts: { data: [{ staff_id: "s1" }] } });
    const datos = { staff_id: "s1", day: "2026-12-01" };
    expect(await ACCIONES.turno.ejecutar(a.ctx, datos)).toEqual({ ok: true });
    expect(llamo(a.db, "delete")).toHaveLength(1);
    const eqs = llamo(a.db, "eq").map((l) => l.args);
    expect(eqs).toEqual(expect.arrayContaining([["restaurant_id", "r1"], ["staff_id", "s1"], ["day", "2026-12-01"]]));
    const b = armar({ shifts: { data: [] } });
    expect(await ACCIONES.turno.ejecutar(b.ctx, datos)).toEqual({ ok: false });
  });

  it("turno ejecutar rechaza datos inventados", async () => {
    const { ctx } = armar({ shifts: { data: [{ staff_id: "s1" }] } });
    expect(await ACCIONES.turno.ejecutar(ctx, { staff_id: "s1", day: "mañana", starts_at: "14:00", ends_at: null })).toEqual({ ok: false });
    expect(await ACCIONES.turno.ejecutar(ctx, { staff_id: "s1", day: "2026-12-01", starts_at: "tarde", ends_at: null })).toEqual({ ok: false });
  });
});

const DIAS = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];
const roster = { data: [{ id: "s1", name: "Ana", area: "cocina" }, { id: "s2", name: "Beto", area: "cocina" }] };

describe("semana", () => {
  it("semana sin historial", async () => {
    sug.mockReturnValue({ days: DIAS, rows: [], avisos: [] });
    const { ctx } = armar({ staff_roster: roster, shifts: { data: [] } });
    expect(await ACCIONES.semana.proponer(ctx, {})).toEqual({ ok: false, mensaje: "No hay historial suficiente para sugerir la semana." });
  });

  it("semana arma resumen y detalle", async () => {
    sug.mockReturnValue({
      days: DIAS,
      rows: [
        { staff_id: "s1", day: "2026-11-30", starts_at: "08:00", ends_at: "16:00" },
        { staff_id: "s2", day: "2026-11-30", starts_at: "16:00", ends_at: null },
        { staff_id: "s1", day: "2026-12-01", starts_at: "08:00", ends_at: "16:00" },
      ],
      avisos: [],
    });
    const { ctx } = armar({ staff_roster: roster, shifts: { data: [] } });
    const r = await ACCIONES.semana.proponer(ctx, {});
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.propuesta.texto).toContain("3 turnos del 30 nov al 6 dic");
    expect(r.propuesta.detalle).toEqual(["Lun 30: Ana 08:00–16:00, Beto 16:00–Cierre", "Mar 1: Ana 08:00–16:00"]);
    expect(r.propuesta.datos.rows).toHaveLength(3);
  });

  it("semana con avisos los cuenta y los pone en el detalle", async () => {
    sug.mockReturnValue({
      days: DIAS,
      rows: [{ staff_id: "s1", day: "2026-11-30", starts_at: "08:00", ends_at: "16:00" }],
      avisos: [{ day: "2026-12-03", area: "cocina", kind: "cierre", n: 1, usual: 2 }],
    });
    const { ctx } = armar({ staff_roster: roster, shifts: { data: [] } });
    const r = await ACCIONES.semana.proponer(ctx, {});
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.propuesta.texto).toMatch(/1 turno del 30 nov al 6 dic, 1 aviso$/);
    expect(r.propuesta.detalle).toContain("Jue 3 · Cocina: 1 al cierre (normalmente 2)");
  });

  it("semana lee los turnos igual que el diálogo (desde 8 semanas atrás, con tope)", async () => {
    sug.mockReturnValue({ days: DIAS, rows: [], avisos: [] });
    const a = armar({ staff_roster: roster, shifts: { data: [] } });
    await ACCIONES.semana.proponer(a.ctx, {});
    expect(sug.mock.calls[0][0]).toMatchObject({ weeks: 1 });
    const start = sug.mock.calls[0][0].start;
    expect(String(llamo(a.db, "gte")[0].args[1]) < start).toBe(true);
    const llenos = Array.from({ length: 1000 }, () => ({ staff_id: "s1", day: "2026-11-23", starts_at: "08:00:00", ends_at: null }));
    const b = armar({ staff_roster: roster, shifts: { data: llenos } });
    expect((await ACCIONES.semana.proponer(b.ctx, {})).ok).toBe(false);
  });

  it("semana guarda sin pisar", async () => {
    const { db, ctx } = armar({ shifts: { data: [{ staff_id: "s1" }] } });
    const rows = [{ staff_id: "s1", day: "2026-11-30", starts_at: "08:00", ends_at: "16:00" }];
    expect(await ACCIONES.semana.ejecutar(ctx, { rows })).toEqual({ ok: true });
    const [filas, opc] = llamo(db, "upsert")[0].args;
    expect(filas).toEqual([{ restaurant_id: "r1", ...rows[0] }]);
    expect(opc).toEqual({ onConflict: "restaurant_id,staff_id,day", ignoreDuplicates: true });
  });

  it("semana ejecutar sin filas nuevas es fallo", async () => {
    const { ctx } = armar({ shifts: { data: [] } });
    expect(await ACCIONES.semana.ejecutar(ctx, { rows: [{ staff_id: "s1", day: "2026-11-30", starts_at: "08:00", ends_at: null }] })).toEqual({ ok: false });
    expect(await ACCIONES.semana.ejecutar(ctx, { rows: [] })).toEqual({ ok: false });
  });
});

const aceite = { id: "p1", name: "Aceite", unit: "caja" };
const harina = { id: "p2", name: "Harina", unit: "costal" };

describe("pedido", () => {
  it("pedido fuera de catálogo", async () => {
    const { ctx } = armar({ products: { data: [] } });
    expect(await ACCIONES.pedido.proponer(ctx, { modo: "productos", productos: [{ nombre: "Caviar", cantidad: 1 }] })).toEqual({
      ok: false,
      mensaje: "No está en el catálogo; dalo de alta en Pedido.",
    });
  });

  it("pedido ya estaba", async () => {
    const { ctx } = armar({ products: { data: [aceite] }, orders: { data: [{ id: "o1" }] }, order_items: { data: [{ product_id: "p1", qty: 2 }] } });
    expect(await ACCIONES.pedido.proponer(ctx, { modo: "productos", productos: [{ nombre: "aceite", cantidad: 1 }] })).toEqual({
      ok: false,
      mensaje: "Ya está en el pedido (2 caja).",
    });
  });

  it("pedido varios en una tarjeta", async () => {
    const { ctx } = armar({ products: { data: [aceite, harina] }, orders: { data: [] } });
    const r = await ACCIONES.pedido.proponer(ctx, { modo: "productos", productos: [{ nombre: "Aceite", cantidad: 2 }, { nombre: "Harina", cantidad: 3 }] });
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.propuesta.detalle).toEqual(["Aceite — 2 caja", "Harina — 3 costal"]);
    expect(r.propuesta.datos.items).toEqual([{ product_id: "p1", qty: 2, unit: "caja" }, { product_id: "p2", qty: 3, unit: "costal" }]);
  });

  it("pedido con el mismo producto dos veces junta en una línea", async () => {
    const { ctx } = armar({ products: { data: [aceite] }, orders: { data: [] } });
    const r = await ACCIONES.pedido.proponer(ctx, { modo: "productos", productos: [{ nombre: "Aceite", cantidad: 2 }, { nombre: "aceite", cantidad: 1 }] });
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.propuesta.detalle).toEqual(["Aceite — 3 caja"]);
    expect(r.propuesta.datos.items).toEqual([{ product_id: "p1", qty: 3, unit: "caja" }]);
    expect(r.propuesta.texto).toContain("Agregar 1 producto al pedido");
  });

  const hist = (semanas: string[]) =>
    semanas.map((w) => ({ product_id: "p1", qty: 2, unit: "caja", from_week: null, orders: { week_start: w }, products: { area: "cocina", unit: "caja" } }));

  it("pedido lo de siempre", async () => {
    const { db, ctx } = armar({
      products: { data: [aceite] },
      orders: { data: [] },
      order_items: { data: hist(["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"]) },
    });
    const r = await ACCIONES.pedido.proponer(ctx, { modo: "lo_de_siempre", area: "cocina" });
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.propuesta.datos.items).toEqual([{ product_id: "p1", qty: 2, unit: "caja" }]);
    expect(llamo(db, "from").filter((l) => l.args[0] === "order_items")).toHaveLength(8); // una consulta por semana de historial
  });

  it("pedido lo de siempre con poco historial", async () => {
    const { ctx } = armar({ products: { data: [aceite] }, orders: { data: [] }, order_items: { data: hist(["2026-11-09", "2026-11-16", "2026-11-23"]) } });
    expect((await ACCIONES.pedido.proponer(ctx, { modo: "lo_de_siempre", area: "cocina" })).ok).toBe(false);
  });

  it("pedido ejecutar sin cambios es fallo", async () => {
    const { ctx } = armar({});
    const datos = { semana: "2026-11-30", items: [{ product_id: "p1", qty: 2, unit: "caja" }] };
    vi.mocked(ensureOrder).mockResolvedValue("o1");
    vi.mocked(addToOrder).mockResolvedValue([]);
    expect(await ACCIONES.pedido.ejecutar(ctx, datos)).toEqual({ ok: false });
    vi.mocked(addToOrder).mockResolvedValue([{ id: "i1" }] as never);
    expect(await ACCIONES.pedido.ejecutar(ctx, datos)).toEqual({ ok: true });
    expect(vi.mocked(ensureOrder).mock.calls[0].slice(1)).toEqual(["r1", "2026-11-30"]);
    expect(vi.mocked(addToOrder).mock.calls[1][3]).toEqual([{ product_id: "p1", qty: 2, unit: "caja", status: "pendiente", from_week: null }]);
    expect(await ACCIONES.pedido.ejecutar(ctx, { semana: "mañana", items: datos.items })).toEqual({ ok: false });
  });
});
