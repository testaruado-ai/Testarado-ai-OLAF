import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { conLimite, esErrorDeNegocio, guardarPendiente, leerPendientes, PENDIENTES_KEY, quitarPendiente, senalLimite, vencida, type Pendiente } from "../pendientes";

function fake(over: Partial<Storage> = {}) {
  const m = new Map<string, string>();
  const ls = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    ...over,
  };
  (globalThis as { localStorage?: unknown }).localStorage = ls;
  return m;
}

const p = (o: Partial<Pendiente> = {}): Pendiente => ({ slug: "olaf", codigo: "abc", at: 1000, confirmada: false, ...o });

beforeEach(() => void fake());
afterEach(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
  vi.useRealTimers();
});

describe("pendientes", () => {
  test("guarda, ordena por at y filtra por slug", () => {
    expect(guardarPendiente(p({ at: 2000 }))).toBe(true);
    guardarPendiente(p({ at: 1000, codigo: "x" }));
    guardarPendiente(p({ slug: "otro", at: 500 }));
    expect(leerPendientes("olaf").map((x) => x.at)).toEqual([1000, 2000]);
  });
  test("no duplica", () => {
    guardarPendiente(p());
    guardarPendiente(p());
    expect(leerPendientes("olaf")).toHaveLength(1);
  });
  test("quitar", () => {
    guardarPendiente(p());
    guardarPendiente(p({ at: 2000 }));
    quitarPendiente(p());
    expect(leerPendientes("olaf").map((x) => x.at)).toEqual([2000]);
  });
  test("vencida", () => {
    expect(vencida(p({ at: 0 }), 1_799_999)).toBe(false);
    expect(vencida(p({ at: 0 }), 1_800_001)).toBe(true);
  });
  test("setItem que lanza", () => {
    fake({ setItem: () => { throw new Error("lleno"); } });
    expect(guardarPendiente(p())).toBe(false);
    expect(() => leerPendientes("olaf")).not.toThrow();
  });
  test("JSON roto", () => {
    fake().set(PENDIENTES_KEY, "{no");
    expect(leerPendientes("olaf")).toEqual([]);
  });
  test("entradas basura se ignoran", () => {
    fake().set(PENDIENTES_KEY, JSON.stringify([null, 1, { slug: "olaf" }, { slug: "olaf", codigo: "abc", at: 5 }]));
    expect(leerPendientes("olaf")).toEqual([{ slug: "olaf", codigo: "abc", at: 5, confirmada: false }]);
    expect(() => guardarPendiente(p())).not.toThrow();
  });
  test("JSON que no es arreglo", () => {
    fake().set(PENDIENTES_KEY, "{}");
    expect(leerPendientes("olaf")).toEqual([]);
  });
  test("sin localStorage", () => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
    expect(leerPendientes("olaf")).toEqual([]);
    expect(guardarPendiente(p())).toBe(false);
  });
  test("senalLimite aborta", () => {
    vi.useFakeTimers();
    const s = senalLimite(50);
    expect(s.aborted).toBe(false);
    vi.advanceTimersByTime(51);
    expect(s.aborted).toBe(true);
  });
  test("esErrorDeNegocio solo con P0001", () => {
    expect(esErrorDeNegocio({ code: "P0001" })).toBe(true);
    for (const c of ["42501", "PGRST301", "PGRST202", undefined]) expect(esErrorDeNegocio({ code: c })).toBe(false);
    expect(esErrorDeNegocio(null)).toBe(false);
  });
  test("conLimite resuelve antes del límite", async () => {
    vi.useFakeTimers();
    await expect(conLimite(Promise.resolve(7), senalLimite(50))).resolves.toBe(7);
  });
  test("conLimite rechaza si se aborta antes", async () => {
    vi.useFakeTimers();
    const r = conLimite(new Promise<number>(() => {}), senalLimite(50));
    const aserto = expect(r).rejects.toMatchObject({ name: "AbortError" });
    vi.advanceTimersByTime(51);
    await aserto;
  });
});
