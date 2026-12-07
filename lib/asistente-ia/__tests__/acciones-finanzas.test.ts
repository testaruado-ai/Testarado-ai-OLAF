import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectedDays } from "@/lib/reglas/nomina";
import { cardFee, netPool, tipPool } from "@/lib/reglas/propinas";
import { weekTotals } from "@/lib/reglas/ventas";
import { nominaBloqueada, payRows, weekPeople } from "@/components/finanzas/cierre";
import { pointKey, type Person } from "@/components/finanzas/types";
import { ACCIONES } from "../acciones";
import { esDia } from "../ayudas";
import type { Ctx } from "../tipos";
import { dbFalsa } from "./db-falsa";

const CATS = ["Proveedores de cocina", "Proveedores de barra", "Gas"];
const armar = (resp: Parameters<typeof dbFalsa>[0]) => {
  const db = dbFalsa(resp);
  const settings = { timezone: "America/Mexico_City", closed_weekdays: [1], tip_pct: 0.05, falta_descanso: false, gastos_categorias: CATS };
  const ctx = { tenant: { restaurant: { id: "r1", settings }, membership: { display_name: "Andrés" } }, db, hoy: "2026-11-27" } as unknown as Ctx;
  return { db, ctx };
};
const llamo = (db: ReturnType<typeof dbFalsa>, m: string) => db.llamadas.filter((l) => l.metodo === m);

// Viernes 27 nov 2026, mediodía en CDMX. La semana va del lunes 23 (cerrado) al domingo 29.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-27T18:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("corte", () => {
  const corte = { id: "c1", cash: 8000, cash_tips: 500, debit: 3000, credit: "1500.5", debit_tips: 300, credit_tips: "150.5", bebidas: null, estado: "pendiente", subido_at: "2026-11-27T05:00:00+00:00" };
  const SUBIDO = corte.subido_at;

  it("aprobar muestra día y montos", async () => {
    const { ctx } = armar({ cortes: { data: corte } });
    const r = await ACCIONES.corte.proponer(ctx, { operacion: "aprobar", dia: "2026-11-26", motivo: "" });
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.propuesta.texto).toBe("Andrés, ¿está bien? Aprobar el corte del jue 26 nov");
    expect(r.propuesta.detalle).toEqual(["Venta: $12,500.50", "Efectivo: $8,000.00", "Propina en efectivo: $500.00", "Débito: $3,000.00", "Propina débito: $300.00", "Crédito: $1,500.50", "Propina crédito: $150.50"]);
    expect(r.propuesta.datos).toEqual({ corte_id: "c1", subido_at: SUBIDO, operacion: "aprobar" });
  });

  it("rechazar pide motivo y lo muestra", async () => {
    const { ctx } = armar({ cortes: { data: corte } });
    expect(await ACCIONES.corte.proponer(ctx, { operacion: "rechazar", dia: "2026-11-26", motivo: " " })).toMatchObject({ ok: false });
    const r = await ACCIONES.corte.proponer(ctx, { operacion: "rechazar", dia: "2026-11-26", motivo: "Falta la foto del voucher" });
    expect(r.ok && r.propuesta.detalle?.at(-1)).toBe("Motivo: Falta la foto del voucher");
    expect(r.ok && r.propuesta.datos).toEqual({ corte_id: "c1", subido_at: SUBIDO, operacion: "rechazar", motivo: "Falta la foto del voucher" });
  });

  it("sin corte o ya revisado no propone", async () => {
    expect(await ACCIONES.corte.proponer(armar({ cortes: { data: null } }).ctx, { operacion: "aprobar", dia: "2026-11-26", motivo: "" })).toEqual({ ok: false, mensaje: "No hay corte del jue 26 nov." });
    const r = await ACCIONES.corte.proponer(armar({ cortes: { data: { ...corte, estado: "aprobado" } } }).ctx, { operacion: "aprobar", dia: "2026-11-26", motivo: "" });
    expect(r).toEqual({ ok: false, mensaje: "El corte del jue 26 nov ya está aprobado." });
  });

  const vigente = { cortes: { data: { estado: "pendiente", subido_at: SUBIDO } } };

  it("ejecutar llama aprobar_corte y rechazar_corte", async () => {
    const a = armar({ ...vigente, aprobar_corte: { data: null } });
    expect(await ACCIONES.corte.ejecutar(a.ctx, { corte_id: "c1", subido_at: SUBIDO, operacion: "aprobar" })).toEqual({ ok: true });
    expect(llamo(a.db, "rpc")[0].args).toEqual(["aprobar_corte", { p_corte: "c1" }]);
    expect(llamo(a.db, "eq").map((l) => l.args)).toEqual([["restaurant_id", "r1"], ["id", "c1"]]);
    const b = armar({ ...vigente, rechazar_corte: { data: null } });
    expect(await ACCIONES.corte.ejecutar(b.ctx, { corte_id: "c1", subido_at: SUBIDO, operacion: "rechazar", motivo: "Mal" })).toEqual({ ok: true });
    expect(llamo(b.db, "rpc")[0].args).toEqual(["rechazar_corte", { p_corte: "c1", p_motivo: "Mal" }]);
    const c = armar({ ...vigente, aprobar_corte: { data: null, error: { message: "Ese corte ya fue aprobado" } } });
    expect(await ACCIONES.corte.ejecutar(c.ctx, { corte_id: "c1", subido_at: SUBIDO, operacion: "aprobar" })).toEqual({ ok: false });
    expect(await ACCIONES.corte.ejecutar(c.ctx, { corte_id: "c1", subido_at: SUBIDO, operacion: "rechazar", motivo: "" })).toEqual({ ok: false });
  });

  it("tarjeta vieja: corte reenviado, ya revisado en Caja o borrado no llama la RPC", async () => {
    const CAMBIO = { ok: false, mensaje: "El corte cambió desde que te lo mostré. Pídemelo de nuevo." };
    const casos = [
      { estado: "pendiente", subido_at: "2026-11-27T06:30:00+00:00" }, // el jefe lo reenvió con otros montos
      { estado: "rechazado", subido_at: SUBIDO }, // Andrés ya lo rechazó en Caja
      { estado: "aprobado", subido_at: SUBIDO },
      null,
    ];
    for (const data of casos) {
      const { db, ctx } = armar({ cortes: { data }, aprobar_corte: { data: null }, rechazar_corte: { data: null } });
      expect(await ACCIONES.corte.ejecutar(ctx, { corte_id: "c1", subido_at: SUBIDO, operacion: "aprobar" })).toEqual(CAMBIO);
      expect(await ACCIONES.corte.ejecutar(ctx, { corte_id: "c1", subido_at: SUBIDO, operacion: "rechazar", motivo: "Mal" })).toEqual(CAMBIO);
      expect(llamo(db, "rpc")).toEqual([]);
    }
    // Una tarjeta de antes de este cambio (sin subido_at) tampoco aprueba a ciegas.
    const { db, ctx } = armar({ ...vigente, aprobar_corte: { data: null } });
    expect(await ACCIONES.corte.ejecutar(ctx, { corte_id: "c1", operacion: "aprobar" })).toEqual(CAMBIO);
    expect(llamo(db, "rpc")).toEqual([]);
  });
});

describe("gasto", () => {
  const base = { dia: "2026-11-26", categoria: "proveedores de COCINA", concepto: "Hielo", monto: 350.5 };

  it("arma la propuesta con la categoría de Ajustes", async () => {
    const r = await ACCIONES.gasto.proponer(armar({}).ctx, base);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.propuesta.texto).toBe("Andrés, ¿está bien? Anotar un gasto de $350.50 el jue 26 nov");
    expect(r.propuesta.detalle).toEqual(["Categoría: Proveedores de cocina", "Concepto: Hielo"]);
    expect(r.propuesta.datos).toEqual({ day: "2026-11-26", monto: 350.5, concepto: "Hielo", categoria: "Proveedores de cocina" });
  });

  it("categoría que no existe pregunta cuál", async () => {
    expect(await ACCIONES.gasto.proponer(armar({}).ctx, { ...base, categoria: "Luz" })).toEqual({ ok: false, mensaje: "¿En qué categoría?", opciones: CATS });
    expect(await ACCIONES.gasto.proponer(armar({}).ctx, { ...base, categoria: "proveedores" })).toMatchObject({ ok: false, opciones: CATS.slice(0, 2) });
  });

  it("valida día y monto como Caja", async () => {
    const { ctx } = armar({});
    expect(await ACCIONES.gasto.proponer(ctx, { ...base, dia: "2026-11-15" })).toMatchObject({ ok: false });
    expect(await ACCIONES.gasto.proponer(ctx, { ...base, monto: 10.555 })).toMatchObject({ ok: false });
    expect(await ACCIONES.gasto.proponer(ctx, { ...base, monto: 0 })).toMatchObject({ ok: false });
  });

  it("ejecutar inserta el gasto del dueño", async () => {
    const { db, ctx } = armar({ gastos: { data: [{ id: "g1" }] } });
    expect(await ACCIONES.gasto.ejecutar(ctx, { day: "2026-11-26", monto: 350.5, concepto: "Hielo", categoria: "Gas" })).toEqual({ ok: true });
    expect(llamo(db, "insert")[0].args[0]).toEqual({ restaurant_id: "r1", day: "2026-11-26", monto: 350.5, concepto: "Hielo", categoria: "Gas", origen: "dueno", foto: null });
    expect(await ACCIONES.gasto.ejecutar(ctx, { day: "2026-11-26", monto: -1, concepto: "Hielo", categoria: "Gas" })).toEqual({ ok: false });
  });
});

describe("asistencia", () => {
  const ana = { staff: { data: [{ id: "s1", name: "Ana" }] } };

  it("poner arma la propuesta y muestra lo de antes", async () => {
    const { ctx } = armar({ ...ana, attendance: { data: { points: "1" } } });
    const r = await ACCIONES.asistencia.proponer(ctx, { operacion: "poner", persona: "ana", dia: "2026-11-26", puntos: 0.5 });
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.propuesta.texto).toBe("Andrés, ¿está bien? Asistencia de Ana el jue 26 nov: medio día");
    expect(r.propuesta.detalle).toEqual(["Antes: día completo"]);
    expect(r.propuesta.datos).toEqual({ staff_id: "s1", day: "2026-11-26", points: 0.5 });
  });

  it("poner: día cerrado sin fila, día que no llega o puntos raros no proponen", async () => {
    const { ctx } = armar({ ...ana, attendance: { data: null } });
    expect(await ACCIONES.asistencia.proponer(ctx, { operacion: "poner", persona: "Ana", dia: "2026-11-23", puntos: 1 })).toEqual({ ok: false, mensaje: "Ese día está cerrado." });
    expect(await ACCIONES.asistencia.proponer(ctx, { operacion: "poner", persona: "Ana", dia: "2026-11-28", puntos: 1 })).toEqual({ ok: false, mensaje: "Ese día todavía no llega." });
    expect(await ACCIONES.asistencia.proponer(ctx, { operacion: "poner", persona: "Ana", dia: "2026-11-26", puntos: 2 })).toMatchObject({ ok: false });
  });

  it("ejecutar poner guarda como la celda", async () => {
    const { db, ctx } = armar({ attendance: { data: [{ staff_id: "s1" }] } });
    expect(await ACCIONES.asistencia.ejecutar(ctx, { staff_id: "s1", day: "2026-11-26", points: 0 })).toEqual({ ok: true });
    const [fila, opc] = llamo(db, "upsert")[0].args;
    expect(fila).toEqual({ restaurant_id: "r1", staff_id: "s1", day: "2026-11-26", points: 0, source: "manual" });
    expect(opc).toEqual({ onConflict: "staff_id,day" });
    expect(await ACCIONES.asistencia.ejecutar(ctx, { staff_id: "s1", day: "2026-11-26", points: 3 })).toEqual({ ok: false });
  });

  it("llenar con el horario: solo días sin captura hasta hoy y sin pisar filas de marcas", async () => {
    const { ctx } = armar({
      staff: { data: [{ id: "s1", name: "Ana" }, { id: "s2", name: "Luis" }] },
      shifts: { data: [
        { staff_id: "s1", day: "2026-11-24" }, { staff_id: "s2", day: "2026-11-24" }, // martes: ya capturado a mano
        { staff_id: "s1", day: "2026-11-25" }, { staff_id: "s2", day: "2026-11-25" }, // miércoles: Luis ya tiene fila de marcas
        { staff_id: "s1", day: "2026-11-28" }, // sábado: todavía no llega
      ] },
      attendance: { data: [{ staff_id: "s1", day: "2026-11-24", source: "manual" }, { staff_id: "s2", day: "2026-11-25", source: "marcas" }] },
    });
    const r = await ACCIONES.asistencia.proponer(ctx, { operacion: "llenar", persona: "", dia: "2026-11-29", puntos: 0 });
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.propuesta.datos).toEqual({ rows: [{ staff_id: "s1", day: "2026-11-25", points: 1 }] });
    expect(r.propuesta.texto).toContain("Llenar con el horario 1 asistencia de la semana del 23 al 29");
    expect(r.propuesta.detalle).toEqual(["mié 25 nov: Ana"]);
  });

  it("llenar sin nada que llenar avisa como la pantalla", async () => {
    const todos = ["2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"].map((day) => ({ staff_id: "s1", day, source: "manual" }));
    const { ctx } = armar({ staff: { data: [] }, shifts: { data: [] }, attendance: { data: todos } });
    expect(await ACCIONES.asistencia.proponer(ctx, { operacion: "llenar", persona: "", dia: "2026-11-24", puntos: 0 })).toEqual({ ok: false, mensaje: "No hay días sin asistencia hasta hoy." });
  });

  it("ejecutar llenar no pisa lo capturado", async () => {
    const { db, ctx } = armar({ attendance: { data: [{ staff_id: "s1" }] } });
    expect(await ACCIONES.asistencia.ejecutar(ctx, { rows: [{ staff_id: "s1", day: "2026-11-25", points: 1 }] })).toEqual({ ok: true });
    const [filas, opc] = llamo(db, "upsert")[0].args;
    expect(filas).toEqual([{ restaurant_id: "r1", staff_id: "s1", day: "2026-11-25", points: 1, source: "manual" }]);
    expect(opc).toEqual({ onConflict: "staff_id,day", ignoreDuplicates: true });
  });
});

describe("pago", () => {
  const DIAS = ["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"];
  // Como llegan de Supabase: numeric a veces como texto.
  const staffDb = [
    { id: "s1", name: "Ana", area: "sala", weekly_salary: "3750", fixed_weekly: null, gets_tips: true, active: true, user_id: null, tip_offset: "1" },
    { id: "s2", name: "Luis", area: "cocina", weekly_salary: 3000, fixed_weekly: null, gets_tips: true, active: true, user_id: "u2", tip_offset: 0 },
    { id: "s3", name: "Eva", area: "barra", weekly_salary: 0, fixed_weekly: "2500", gets_tips: false, active: true, user_id: null, tip_offset: 0 },
  ];
  const att = [
    { staff_id: "s1", day: "2026-11-24", points: 1 }, { staff_id: "s1", day: "2026-11-25", points: "0.5" }, { staff_id: "s1", day: "2026-11-26", points: 1 },
    { staff_id: "s2", day: "2026-11-24", points: 1 }, { staff_id: "s2", day: "2026-11-26", points: 1 },
    { staff_id: "s3", day: "2026-11-25", points: 1 },
  ];
  const shifts = [{ staff_id: "s1", day: "2026-11-24" }, { staff_id: "s1", day: "2026-11-25" }, { staff_id: "s1", day: "2026-11-26" }, { staff_id: "s1", day: "2026-11-27" }];
  const ventas = [{ day: "2026-11-24", cash: "20000", cash_tips: 0, debit: 5000, credit: 1000 }, { day: "2026-11-25", cash: 18000, cash_tips: 0, debit: 0, credit: 0 }];
  const resp = (paid: unknown[] = []) => ({
    staff: { data: staffDb }, attendance: { data: att }, shifts: { data: shifts }, sales_days: { data: ventas },
    week_payments: { data: paid }, attendance_adjust: { data: [{ staff_id: "s2", delta: "0.5", tip_delta: 1 }] }, tip_deductions: { data: [{ amount: "100" }] },
  });

  /** Lo que calcula la pantalla (page.tsx + finanzas-board.tsx) con los mismos datos, ya convertidos. */
  function pantalla(paid: Parameters<typeof payRows>[0]["paid"] = []) {
    const staff: Person[] = staffDb.map((p) => ({ ...p, weekly_salary: Number(p.weekly_salary), fixed_weekly: p.fixed_weekly === null ? null : Number(p.fixed_weekly), tip_offset: Number(p.tip_offset) }));
    const points = Object.fromEntries(att.map((a) => [pointKey(a.staff_id, a.day), Number(a.points)]));
    const sales = Object.fromEntries(ventas.map((s) => [s.day, { day: s.day, cash: Number(s.cash), cash_tips: Number(s.cash_tips), debit: Number(s.debit), credit: Number(s.credit) }]));
    // Como la pantalla: la bolsa sale del ingreso (venta y propinas) menos la comisión de Ajustes (2.49 % si no hay otra).
    const ingreso = weekTotals(DIAS.map((d) => sales[d] ?? { day: d, cash: 0, cash_tips: 0, debit: 0, credit: 0 })).ingreso;
    const pool = netPool(tipPool(ingreso, 0.05, cardFee({})), [100]);
    const people = weekPeople(staff, points, DIAS, paid.map((p) => p.staff_id));
    const expected = expectedDays(shifts, (d) => d !== "2026-11-23", "2026-11-27");
    return { pool, ...payRows({ people, points, days: DIAS, pool, paid, expected, ajuste: { s2: 0.5 }, rest: 0, tipAjuste: { s2: 1 } }) };
  }

  it("nómina: mismos montos que la pantalla, cada persona y el total", async () => {
    const { ctx } = armar(resp());
    const r = await ACCIONES.pago.proponer(ctx, { que: "nomina", semana: "2026-11-29", persona: "" });
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    const p = pantalla();
    const pagos = r.propuesta.datos.pagos as { staff_id: string; nomina: number; propina: number; bolsa: number }[];
    expect(pagos.map((x) => [x.staff_id, x.nomina, x.propina])).toEqual(p.rows.map((x) => [x.person.id, x.nomina, x.propina]));
    expect(pagos.every((x) => x.bolsa === p.pool)).toBe(true);
    const total = p.rows.reduce((a, x) => a + x.nomina, 0);
    expect(r.propuesta.texto).toBe(`Andrés, ¿está bien? Pagar la nómina de la semana del 23 al 29 de noviembre de 2026: ${new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(total)}`);
    // Hoy es viernes 27: la semana sigue en curso y la tarjeta lo avisa arriba.
    expect(r.propuesta.detalle).toHaveLength(p.rows.length + 2);
    expect(r.propuesta.detalle?.[0]).toBe("Semana en curso: es lo ganado hasta hoy");
    expect(r.propuesta.detalle?.[1]).toMatch(/^Ana: \$/);
    expect(r.propuesta.detalle?.at(-1)).toMatch(/^Total: \$/);
    expect(r.propuesta.datos.week).toBe("2026-11-23");
  });

  it("nómina de una persona y semana ya pagada", async () => {
    const r = await ACCIONES.pago.proponer(armar(resp()).ctx, { que: "nomina", semana: "2026-11-24", persona: "Luis" });
    expect(r.ok && (r.propuesta.datos.pagos as unknown[]).length).toBe(1);
    expect(r.ok && r.propuesta.texto).toContain("Pagar la nómina de Luis de la semana");
    const pagados = ["s1", "s2", "s3"].map((staff_id) => ({ staff_id, dias: 1, puntos: 1, nomina: 100, propina: 0, signed_at: null, propina_paid_at: "2026-11-29T10:00:00Z" }));
    expect(await ACCIONES.pago.proponer(armar(resp(pagados)).ctx, { que: "nomina", semana: "2026-11-24", persona: "" })).toMatchObject({ ok: false, mensaje: expect.stringContaining("ya está pagada") });
  });

  it("semana que no empieza no se paga", async () => {
    expect(await ACCIONES.pago.proponer(armar(resp()).ctx, { que: "nomina", semana: "2026-12-01", persona: "" })).toEqual({ ok: false, mensaje: "Esa semana todavía no empieza." });
  });

  const CAMBIO = { ok: false, mensaje: "Los montos cambiaron desde que te los mostré. Pídemelo de nuevo." };

  it("ejecutar nómina guarda igual que Pagar (sin pisar pagos de otro lado)", async () => {
    const r = await ACCIONES.pago.proponer(armar(resp()).ctx, { que: "nomina", semana: "2026-11-29", persona: "" });
    // week_payments: primero se relee la semana (sin pagos) y luego se guarda.
    const { db, ctx } = armar({ ...resp(), week_payments: [{ data: [] }, { data: [{ staff_id: "s1" }] }] });
    if (!r.ok) throw new Error("sin propuesta");
    vi.setSystemTime(new Date("2026-11-27T19:00:00Z"));
    expect(await ACCIONES.pago.ejecutar(ctx, r.propuesta.datos)).toEqual({ ok: true });
    const [filas, opc] = llamo(db, "upsert")[0].args as [Record<string, unknown>[], unknown];
    expect(opc).toEqual({ onConflict: "restaurant_id,week,staff_id", ignoreDuplicates: true });
    const p = pantalla();
    expect(filas).toHaveLength(p.rows.length);
    const ana = p.rows.find((x) => x.person.id === "s1")!;
    expect(filas[0]).toEqual({
      restaurant_id: "r1", week: "2026-11-23", staff_id: "s1", pago_fijo: false, dias: ana.days, puntos: ana.points, nomina: ana.nomina, propina: ana.propina,
      sueldo_semanal: 3750, bolsa: p.pool, puntos_total: p.totalPoints, propina_paid_at: null,
    });
    // Eva no recibe propina: su propina queda pagada con la hora del Sí.
    expect(filas.find((f) => f.staff_id === "s3")?.propina_paid_at).toBe("2026-11-27T19:00:00.000Z");
    expect(await ACCIONES.pago.ejecutar(ctx, { que: "nomina", week: "2026-11-24", pagos: r.propuesta.datos.pagos })).toEqual({ ok: false });
  });

  it("ejecutar nómina con montos o personas que cambiaron no guarda nada", async () => {
    const r = await ACCIONES.pago.proponer(armar(resp()).ctx, { que: "nomina", semana: "2026-11-29", persona: "" });
    if (!r.ok) throw new Error("sin propuesta");
    // Le quitaron a Ana la asistencia del jueves después de la tarjeta.
    const a = armar({ ...resp(), attendance: { data: att.filter((x) => !(x.staff_id === "s1" && x.day === "2026-11-26")) } });
    expect(await ACCIONES.pago.ejecutar(a.ctx, r.propuesta.datos)).toEqual(CAMBIO);
    expect(llamo(a.db, "upsert")).toEqual([]);
    // A Luis ya le pagaron en Finanzas.
    const b = armar(resp([{ staff_id: "s2", dias: 1, puntos: 1, nomina: 100, propina: 0, signed_at: null, propina_paid_at: null }]));
    expect(await ACCIONES.pago.ejecutar(b.ctx, r.propuesta.datos)).toEqual(CAMBIO);
    expect(llamo(b.db, "upsert")).toEqual([]);
  });

  it("propina: con la nómina pagada (aunque esté firmada) y la propina sin firmar; montos de hoy", async () => {
    const paid = [
      { staff_id: "s1", dias: 3, puntos: 3, nomina: 1000, propina: 1, signed_at: "2026-11-29T10:00:00Z", propina_paid_at: null, propina_signed_at: null },
      { staff_id: "s2", dias: 3, puntos: 3, nomina: 900, propina: 1, signed_at: "2026-11-29T10:00:00Z", propina_paid_at: null, propina_signed_at: "2026-12-01T10:00:00Z" },
    ];
    const { ctx } = armar(resp(paid));
    const r = await ACCIONES.pago.proponer(ctx, { que: "propina", semana: "2026-11-23", persona: "" });
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    const p = pantalla(paid.map((x) => ({ ...x })));
    const ana = p.rows.find((x) => x.person.id === "s1")!;
    expect(r.propuesta.datos.pagos).toEqual([{ staff_id: "s1", propina: ana.propinaHoy, bolsa: p.pool, puntos: ana.points, puntos_total: p.totalPoints, propina_paid_at: expect.any(String) }]);
    // Faltan jueves 26 y viernes 27 de venta: como el aviso de Pagar.
    expect(r.propuesta.detalle?.[0]).toBe("Propina provisional: falta la venta de 2 días");
  });

  it("propina sin nómina pagada pide pagarla primero", async () => {
    expect(await ACCIONES.pago.proponer(armar(resp()).ctx, { que: "propina", semana: "2026-11-23", persona: "" })).toMatchObject({ ok: false, mensaje: expect.stringContaining("Primero hay que pagar la nómina") });
  });

  // La nómina de Luis ya está firmada: eso no frena la propina, solo la firma de la propina.
  const nominaPagada = ["s1", "s2"].map((staff_id) => ({ staff_id, dias: 3, puntos: 3, nomina: 1000, propina: 1, signed_at: staff_id === "s2" ? "2026-11-29T10:00:00Z" : null, propina_paid_at: null, propina_signed_at: null }));
  const propuestaPropina = async () => {
    const r = await ACCIONES.pago.proponer(armar(resp(nominaPagada)).ctx, { que: "propina", semana: "2026-11-23", persona: "" });
    if (!r.ok) throw new Error("sin propuesta");
    return r.propuesta.datos as { que: string; week: string; pagos: Record<string, unknown>[] };
  };

  it("ejecutar propina actualiza solo con la propina sin firmar y sin pagar", async () => {
    const datos = await propuestaPropina();
    expect(datos.pagos.map((p) => p.staff_id)).toEqual(["s1", "s2"]);
    const { db, ctx } = armar({ ...resp(), week_payments: [{ data: nominaPagada }, { data: [{ staff_id: "s1" }] }] });
    expect(await ACCIONES.pago.ejecutar(ctx, datos)).toEqual({ ok: true });
    const p = datos.pagos[0];
    expect(llamo(db, "update")[0].args[0]).toEqual({ propina: p.propina, bolsa: p.bolsa, puntos: p.puntos, puntos_total: p.puntos_total, propina_paid_at: "2026-11-27T18:00:00.000Z" });
    expect(llamo(db, "is").map((l) => l.args)).toEqual([["propina_signed_at", null], ["propina_paid_at", null], ["propina_signed_at", null], ["propina_paid_at", null]]);
    expect(await ACCIONES.pago.ejecutar(ctx, { ...datos, pagos: [{ staff_id: "s1", propina: "500" }] })).toEqual({ ok: false });
  });

  it("ejecutar propina con la venta cambiada o ya pagada en Finanzas no paga a nadie", async () => {
    const datos = await propuestaPropina();
    const a = armar({ ...resp(nominaPagada), sales_days: { data: [...ventas, { day: "2026-11-26", cash: 9000, cash_tips: 0, debit: 0, credit: 0 }] } });
    expect(await ACCIONES.pago.ejecutar(a.ctx, datos)).toEqual(CAMBIO);
    expect(llamo(a.db, "update")).toEqual([]);
    const b = armar(resp([{ ...nominaPagada[0], propina_paid_at: "2026-11-27T17:00:00Z" }, nominaPagada[1]]));
    expect(await ACCIONES.pago.ejecutar(b.ctx, datos)).toEqual(CAMBIO);
    expect(llamo(b.db, "update")).toEqual([]);
  });

  it("propina a medias: sigue con los demás y dice a quién revisar", async () => {
    const datos = await propuestaPropina();
    // Ana se paga; lo de Luis no se guarda (p. ej. firmó en ese momento).
    const { db, ctx } = armar({ ...resp(), week_payments: [{ data: nominaPagada }, { data: [{ staff_id: "s1" }] }, { data: [] }] });
    expect(await ACCIONES.pago.ejecutar(ctx, datos)).toEqual({ ok: false, mensaje: "Pagué la propina a 1 de 2; revisa en Finanzas a: Luis." });
    expect(llamo(db, "update")).toHaveLength(2);
    // Nadie: el fallo de siempre.
    const nadie = armar({ ...resp(), week_payments: [{ data: nominaPagada }, { data: [] }] });
    expect(await ACCIONES.pago.ejecutar(nadie.ctx, datos)).toEqual({ ok: false });
  });

  // Candados por recibo
  const paid = (o: object) => ({ staff_id: "s1", dias: 3, puntos: 3, nomina: 1000, propina: 1, signed_at: null, propina_paid_at: null, propina_signed_at: null, ...o });
  it("quitar el pago de nómina no se puede con cualquiera de las dos firmas", () => {
    expect(nominaBloqueada(null)).toBe(false);
    expect(nominaBloqueada(paid({}))).toBe(false);
    expect(nominaBloqueada(paid({ signed_at: "2026-11-29T10:00:00Z" }))).toBe(true);
    expect(nominaBloqueada(paid({ propina_signed_at: "2026-12-01T10:00:00Z" }))).toBe(true);
  });
  it("la propina firmada ya no se paga ni se corrige", async () => {
    const firmada = paid({ propina_signed_at: "2026-12-01T10:00:00Z" });
    expect(await ACCIONES.pago.proponer(armar(resp([firmada])).ctx, { que: "propina", semana: "2026-11-23", persona: "Ana" })).toMatchObject({ ok: false });
  });
});

describe("esDia", () => {
  it("solo días que existen", () => {
    for (const d of ["2026-11-30", "2028-02-29", "2026-12-31"]) expect(esDia(d)).toBe(true);
    for (const d of ["2026-11-31", "2026-02-29", "2026-13-01", "2026-00-10", "2026-1-01", 20261130, null]) expect(esDia(d)).toBe(false);
  });

  it("una fecha imposible no truena: pide el dato otra vez", async () => {
    expect(await ACCIONES.pago.proponer(armar({}).ctx, { que: "nomina", semana: "2026-11-31", persona: "" })).toEqual({ ok: false, mensaje: "Dime si pago la nómina o la propina, y de qué semana." });
    expect(await ACCIONES.corte.proponer(armar({}).ctx, { operacion: "aprobar", dia: "2026-11-31", motivo: "" })).toMatchObject({ ok: false });
  });
});
