import { afterEach, describe, expect, it, vi } from "vitest";
import { dbFalsa } from "./db-falsa";
import type { Fila } from "../historial";

vi.mock("@/lib/asistente", () => ({ responder: vi.fn() }));
vi.mock("@/lib/tenant", () => ({ requireModule: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { responder } from "@/lib/asistente";
import { requireModule } from "@/lib/tenant";
import { createClient } from "@/lib/supabase/server";
import { llamadasHoy } from "../historial";
import { GET } from "@/app/api/asistente/route";

const tenant = {
  restaurant: { id: "r1", slug: "olaf", name: "Olaf", settings: { timezone: "America/Mexico_City" } },
  membership: { display_name: "Andrés", role: "dueno" },
};
const filas = (f: Partial<Fila>[] = []) => ({ data: Object.assign(f, { id: "m1" }) });
const preparar = (previas: Partial<Fila>[] = []) => {
  const db = dbFalsa({ asistente_mensajes: filas(previas) });
  vi.mocked(requireModule).mockResolvedValue(tenant as never);
  vi.mocked(createClient).mockResolvedValue(db as never);
  vi.mocked(responder).mockResolvedValue({ lineas: ["Venta $1,000"], link: { href: "/olaf/actividad", label: "Actividad" } });
  return db;
};
const inserts = (db: ReturnType<typeof dbFalsa>) => db.llamadas.filter((l) => l.metodo === "insert").map((l) => l.args[0] as Record<string, unknown>);
const pedir = () => GET(new Request("http://x/api/asistente?slug=olaf&q=venta"));

afterEach(() => vi.restoreAllMocks());

describe("pregunta rápida", () => {
  it("rápida guarda 2 filas sin tokens", async () => {
    const db = preparar();
    await pedir();
    const [andres, asistente, ...resto] = inserts(db);
    expect(resto).toEqual([]);
    expect(andres).toMatchObject({ de: "andres", texto: "¿Cómo va la venta?", tokens_in: null });
    expect(asistente).toMatchObject({ de: "asistente", texto: "Hola, Andrés.\nVenta $1,000", tokens_in: null, tokens_out: null, tokens_cache: null });
  });

  it("rápida lleva saludo si es la primera", async () => {
    preparar();
    expect((await (await pedir()).json()).lineas).toEqual(["Hola, Andrés.", "Venta $1,000"]);
  });

  it("vacío no se oculta tras el saludo", async () => {
    const db = preparar();
    vi.mocked(responder).mockResolvedValue({ lineas: [], vacio: "Mañana está cerrado.", link: { href: "/olaf/horarios", label: "Horarios" } });
    expect((await (await pedir()).json()).lineas).toEqual(["Hola, Andrés.", "Mañana está cerrado."]);
    expect(inserts(db)[1]).toMatchObject({ texto: "Hola, Andrés.\nMañana está cerrado." });
  });

  it("sin saludo si ya hubo respuesta hoy", async () => {
    const db = preparar([{ de: "asistente", texto: "x", at: new Date().toISOString() }]);
    expect((await (await pedir()).json()).lineas).toEqual(["Venta $1,000"]);
    expect(inserts(db)[1]).toMatchObject({ texto: "Venta $1,000" });
  });

  it("rápida no cuenta para el tope", async () => {
    const db = preparar();
    await pedir();
    // Lo que se guardó (sin tokens) se lee de vuelta como historial del día.
    const guardadas = inserts(db).map((f, i) => ({ ...f, id: `m${i}`, at: new Date().toISOString() })) as unknown as Fila[];
    const ctx = { tenant, db: dbFalsa({ asistente_mensajes: { data: guardadas } }), hoy: "x" };
    expect(await llamadasHoy(ctx as never)).toBe(0);
  });

  it.each([
    ["from", (db: object) => vi.mocked(createClient).mockResolvedValue({ ...db, from: () => { throw new Error("db"); } } as never)],
    ["createClient", () => vi.mocked(createClient).mockRejectedValue(new Error("cookies"))],
  ])("si falla el historial (%s) igual responde", async (_n, romper) => {
    romper(preparar());
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await pedir();
    expect(r.status).toBe(200);
    expect((await r.json()).lineas).toEqual(["Venta $1,000"]);
    expect(log).toHaveBeenCalledWith("asistente", "historial");
  });
});
