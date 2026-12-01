import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Ctx } from "../tipos";

const ejecutar = vi.hoisted(() => vi.fn());
vi.mock("../acciones", () => ({ ACCIONES: { nota: { ejecutar } } }));

import { confirmar } from "../confirmar";

type F = { id: string; de: string; user_id: string; restaurant_id: string; at: string; estado: string | null; accion: unknown; texto: string };
const AHORA = "2026-11-26T18:00:00Z"; // mediodía en CDMX
const fila = (p: Partial<F> = {}): F => ({
  id: "a1", de: "accion", user_id: "u1", restaurant_id: "r1", at: AHORA, estado: "pendiente",
  accion: { tipo: "nota", texto: "Andrés, ¿está bien? Nota", datos: { x: 1 } }, texto: "Andrés, ¿está bien? Nota", ...p,
});

/** Tabla en memoria: select/update filtran por eq; insert agrega. `falla`: el insert del resultado o el update a fallo dan error. */
function armar(filas: F[], falla: { guardar?: boolean; aFallo?: boolean } = {}) {
  const insertados: Record<string, unknown>[] = [];
  const from = () => {
    let modo = "select";
    let cambios: Partial<F> = {};
    const filtros: [string, unknown][] = [];
    const b: Record<string, unknown> = {
      select: () => b,
      update: (c: Partial<F>) => ((modo = "update"), (cambios = c), b),
      insert: (r: Record<string, unknown>) => (insertados.push(r), (modo = "insert"), b),
      eq: (k: string, v: unknown) => (filtros.push([k, v]), b),
      maybeSingle: () => Promise.resolve({ data: filas.find((f) => filtros.every(([k, v]) => f[k as keyof F] === v)) ?? null }),
      single: () => Promise.resolve(falla.guardar ? { data: null, error: { code: "x" } } : { data: { id: "m" }, error: null }),
      then: (ok: (r: unknown) => unknown) => {
        if (modo === "update" && cambios.estado === "fallo" && falla.aFallo) return Promise.resolve({ data: null, error: { code: "x" } }).then(ok);
        const hit = filas.filter((f) => filtros.every(([k, v]) => f[k as keyof F] === v));
        if (modo === "update") hit.forEach((f) => Object.assign(f, cambios));
        return Promise.resolve({ data: hit.map((f) => ({ id: f.id })), error: null }).then(ok);
      },
    };
    return b;
  };
  const ctx = {
    tenant: { restaurant: { id: "r1", settings: { timezone: "America/Mexico_City" } }, membership: { display_name: "Andrés" }, userId: "u1" },
    db: { from },
    hoy: "2026-11-26",
  } as unknown as Ctx;
  return { ctx, insertados };
}

beforeEach(() => ejecutar.mockReset().mockResolvedValue({ ok: true }));
afterEach(() => vi.restoreAllMocks());

describe("confirmar", () => {
  it("Sí ejecuta una vez", async () => {
    const { ctx, insertados } = armar([fila()]);
    expect(await confirmar(ctx, "a1", true)).toEqual({ estado: "hecha", mensaje: "Hecho." });
    expect(await confirmar(ctx, "a1", true)).toEqual({ estado: "hecha", mensaje: "Hecho." });
    expect(ejecutar).toHaveBeenCalledTimes(1);
    expect(ejecutar).toHaveBeenCalledWith(ctx, { x: 1 });
    expect(insertados).toEqual([expect.objectContaining({ de: "accion", texto: "Andrés confirmó: Andrés, ¿está bien? Nota. Hecho." })]);
  });

  it("No no ejecuta", async () => {
    const filas = [fila()];
    const { ctx, insertados } = armar(filas);
    expect(await confirmar(ctx, "a1", false)).toEqual({ estado: "rechazada", mensaje: "Cancelado." });
    expect(ejecutar).not.toHaveBeenCalled();
    expect(filas[0].estado).toBe("rechazada");
    expect(insertados[0]).toMatchObject({ texto: "Andrés canceló: Andrés, ¿está bien? Nota" });
  });

  it("de otro día no ejecuta", async () => {
    const { ctx } = armar([fila({ at: "2026-11-25T18:00:00Z" })]);
    expect(await confirmar(ctx, "a1", true)).toEqual({ estado: "fallo", mensaje: "Esa propuesta ya no vale. Pídemela de nuevo." });
    expect(ejecutar).not.toHaveBeenCalled();
  });

  it("de otro usuario no ejecuta", async () => {
    const { ctx } = armar([fila({ user_id: "u2" })]);
    expect((await confirmar(ctx, "a1", true)).estado).toBe("fallo");
    expect(ejecutar).not.toHaveBeenCalled();
  });

  it("falla queda en fallo", async () => {
    ejecutar.mockResolvedValue({ ok: false });
    const filas = [fila()];
    const { ctx, insertados } = armar(filas);
    expect(await confirmar(ctx, "a1", true)).toEqual({ estado: "fallo", mensaje: "No se pudo. Ábrelo en la pantalla." });
    expect(filas[0].estado).toBe("fallo");
    expect(insertados[0]).toMatchObject({ texto: "Andrés confirmó: Andrés, ¿está bien? Nota. No se pudo." });
  });

  it("falla con mensaje de la acción: lo regresa y lo deja en el historial", async () => {
    const mensaje = "El corte cambió desde que te lo mostré. Pídemelo de nuevo.";
    ejecutar.mockResolvedValue({ ok: false, mensaje });
    const filas = [fila()];
    const { ctx, insertados } = armar(filas);
    expect(await confirmar(ctx, "a1", true)).toEqual({ estado: "fallo", mensaje });
    expect(filas[0].estado).toBe("fallo");
    expect(insertados[0]).toMatchObject({ texto: `Andrés confirmó: Andrés, ¿está bien? Nota. ${mensaje}` });
  });

  it("si ya se hizo pero no se guarda el mensaje del resultado, igual es hecha", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const filas = [fila()];
    const { ctx } = armar(filas, { guardar: true });
    expect(await confirmar(ctx, "a1", true)).toEqual({ estado: "hecha", mensaje: "Hecho." });
    expect(filas[0].estado).toBe("hecha");
    expect(log.mock.calls).toEqual([["asistente", "historial"]]);
  });

  it("si no se puede marcar fallo, igual regresa fallo y lo registra", async () => {
    ejecutar.mockResolvedValue({ ok: false });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { ctx } = armar([fila()], { aFallo: true, guardar: true });
    expect((await confirmar(ctx, "a1", true)).estado).toBe("fallo");
    expect(log.mock.calls).toEqual([["asistente", "historial"], ["asistente", "historial"]]);
  });

  it("tipo desconocido es fallo", async () => {
    const filas = [fila({ accion: { tipo: "x", texto: "t", datos: {} } })];
    const { ctx } = armar(filas);
    expect((await confirmar(ctx, "a1", true)).estado).toBe("fallo");
    expect(filas[0].estado).toBe("fallo");
  });
});
