import { describe, expect, it } from "vitest";
import { consultar } from "../consultar";
import type { Ctx } from "../tipos";
import { dbFalsa } from "./db-falsa";

const armar = (resp: Parameters<typeof dbFalsa>[0] = { staff: { data: [{ name: "Ana" }], count: 1 }, sales_days: { data: [], count: 0 } }) => {
  const db = dbFalsa(resp);
  const ctx = { tenant: { restaurant: { id: "r1" } }, db, hoy: "2026-11-26" } as unknown as Ctx;
  return { db, ctx };
};
const llamo = (db: ReturnType<typeof dbFalsa>, m: string) => db.llamadas.filter((l) => l.metodo === m);

describe("consultar", () => {
  it("rechaza tabla fuera de la lista", async () => {
    const { db, ctx } = armar();
    expect(await consultar(ctx, { tabla: "memberships" })).toEqual({ error: "Tabla no permitida." });
    expect(llamo(db, "from")).toHaveLength(0);
  });

  it("rechaza columna no permitida", async () => {
    const { ctx } = armar();
    expect(await consultar(ctx, { tabla: "staff", filtros: [{ columna: "monthly_salary", op: "gte", valor: 1 }] })).toEqual({
      error: "Columna no permitida: monthly_salary.",
    });
  });

  it("siempre filtra por restaurant_id", async () => {
    const { db, ctx } = armar();
    await consultar(ctx, { tabla: "staff" });
    expect(llamo(db, "eq")[0].args).toEqual(["restaurant_id", "r1"]);
    expect(await consultar(ctx, { tabla: "staff", filtros: [{ columna: "restaurant_id", op: "eq", valor: "otro" }] })).toEqual({
      error: "Columna no permitida: restaurant_id.",
    });
  });

  it("tope de 50", async () => {
    const a = armar();
    await consultar(a.ctx, { tabla: "staff", limite: 500 });
    expect(llamo(a.db, "limit")[0].args).toEqual([50]);
    const b = armar();
    await consultar(b.ctx, { tabla: "staff" });
    expect(llamo(b.db, "limit")[0].args).toEqual([50]);
  });

  it("regresa total", async () => {
    const { ctx } = armar({ sales_days: { data: [{ day: "2026-11-25" }], count: 120 } });
    expect(await consultar(ctx, { tabla: "sales_days" })).toEqual({ filas: [{ day: "2026-11-25" }], total: 120 });
  });

  it("ilike escapa comodines", async () => {
    const { db, ctx } = armar();
    await consultar(ctx, { tabla: "staff", filtros: [{ columna: "name", op: "ilike", valor: "50%" }] });
    expect(llamo(db, "ilike")[0].args).toEqual(["name", "%50\\%%"]);
  });
});
