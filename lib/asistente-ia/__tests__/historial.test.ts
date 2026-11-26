import { afterEach, describe, expect, it, vi } from "vitest";
import { dbFalsa } from "./db-falsa";
import { cargarHoy, cargarNotas, conSaludo, guardar, llamadasHoy, type Fila } from "../historial";
import type { Ctx } from "../tipos";

const fila = (o: Partial<Fila>): Fila => ({ id: "x", restaurant_id: "r", user_id: "u", at: "2026-11-26T20:00:00Z", de: "andres", texto: "t", accion: null, estado: null, tokens_in: null, tokens_out: null, tokens_cache: null, ...o });
const ctx = (db: ReturnType<typeof dbFalsa>): Ctx =>
  ({ tenant: { restaurant: { id: "r1", settings: { timezone: "America/Mexico_City" } } }, db, hoy: "2026-11-26" }) as unknown as Ctx;

afterEach(() => vi.useRealTimers());

describe("conSaludo", () => {
  it("saludo solo la primera vez", () => {
    expect(conSaludo(["A"], "Andrés", [])).toEqual(["Hola, Andrés.", "A"]);
    expect(conSaludo(["A"], "Andrés", [fila({ de: "asistente" })])).toEqual(["A"]);
    expect(conSaludo(["A"], null, [])).toEqual(["Hola.", "A"]);
  });
});

describe("cargarHoy", () => {
  it("deja solo el día laboral de hoy, ordenado", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T05:30:00Z"));
    const db = dbFalsa({
      asistente_mensajes: {
        data: [
          fila({ id: "b", at: "2026-11-27T03:00:00Z" }), // 21:00 del 26
          fila({ id: "ayer", at: "2026-11-26T11:00:00Z" }), // 05:00 del 26 -> día laboral 25
          fila({ id: "a", at: "2026-11-26T20:00:00Z" }),
        ],
      },
    });
    expect((await cargarHoy(ctx(db))).map((f) => f.id)).toEqual(["a", "b"]);
  });
  it("lanza si la base falla (el tope de llamadas no puede quedar en 0)", async () => {
    const db = dbFalsa({ asistente_mensajes: { data: null, error: { message: "x" } } });
    await expect(cargarHoy(ctx(db))).rejects.toBeTruthy();
  });
});

describe("llamadasHoy", () => {
  it("cuenta solo filas con tokens_in", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T05:30:00Z"));
    const db = dbFalsa({ asistente_mensajes: { data: [fila({ tokens_in: 5 }), fila({}), fila({ tokens_in: 1 })] } });
    expect(await llamadasHoy(ctx(db))).toBe(2);
  });
});

describe("guardar", () => {
  it("inserta con restaurant_id y tokens, regresa el id", async () => {
    const db = dbFalsa({ asistente_mensajes: { data: { id: "nuevo" } } });
    const id = await guardar(ctx(db), { de: "asistente", texto: "hola", tokens: { in: 1, out: 2, cache: 3 } });
    expect(id).toBe("nuevo");
    expect(db.llamadas.find((l) => l.metodo === "insert")!.args[0]).toMatchObject({
      restaurant_id: "r1", de: "asistente", texto: "hola", tokens_in: 1, tokens_out: 2, tokens_cache: 3,
    });
  });
  it("lanza si falla", async () => {
    const db = dbFalsa({ asistente_mensajes: { data: null, error: { message: "x" } } });
    await expect(guardar(ctx(db), { de: "andres", texto: "t" })).rejects.toBeTruthy();
  });
});

describe("cargarNotas", () => {
  it("regresa los textos", async () => {
    const db = dbFalsa({ asistente_notas: { data: [{ texto: "a" }, { texto: "b" }] } });
    expect(await cargarNotas(ctx(db))).toEqual(["a", "b"]);
  });
  it("lanza si la base falla (las notas no desaparecen calladas)", async () => {
    const db = dbFalsa({ asistente_notas: { data: null, error: { message: "x" } } });
    await expect(cargarNotas(ctx(db))).rejects.toBeTruthy();
  });
});
