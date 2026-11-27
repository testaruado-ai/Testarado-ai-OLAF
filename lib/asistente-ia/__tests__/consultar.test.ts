import { describe, expect, it } from "vitest";
import { consultar, SCHEMA_CONSULTAR } from "../consultar";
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

  // Sin grant de lectura en la base: antes daban "permission denied" y el asistente decía que no podía leer.
  it("las tablas de tareas del día no van por consultar", async () => {
    const { ctx } = armar();
    for (const tabla of ["task_extras", "task_checks", "task_log"]) expect(await consultar(ctx, { tabla })).toEqual({ error: "Tabla no permitida." });
  });

  it("la descripción le dice al modelo qué columnas puede usar", () => {
    expect(SCHEMA_CONSULTAR.properties.tabla.description).toContain("shifts: Turnos programados por persona y día. Columnas: day, starts_at, ends_at.");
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

  it("rechaza operador no permitido", async () => {
    const { ctx } = armar();
    const f = [{ columna: "name", op: "neq", valor: "x" }] as never;
    expect(await consultar(ctx, { tabla: "staff", filtros: f })).toEqual({ error: "Operador no permitido: neq." });
  });

  it("rechaza forma mal formada", async () => {
    const { ctx } = armar();
    expect(await consultar(ctx, { tabla: "staff", filtros: "x" as never })).toEqual({ error: "Consulta mal formada." });
    expect(await consultar(ctx, { tabla: "staff", orden: { asc: true } as never })).toEqual({ error: "Consulta mal formada." });
    expect(await consultar(ctx, { tabla: "staff", orden: { columna: "monthly_salary", asc: true } })).toEqual({
      error: "Columna no permitida: monthly_salary.",
    });
  });

  it("actividad da el nombre de quien lo hizo; sin nombre conocido es Sistema", async () => {
    const { db, ctx } = armar({
      actividad: { data: [{ tipo: "a", actor: "u1" }, { tipo: "b", actor: null }, { tipo: "c", actor: "u9" }], count: 3 },
      nombres_equipo: { data: [{ user_id: "u1", nombre: "Andrés" }] },
    });
    expect(await consultar(ctx, { tabla: "actividad" })).toEqual({
      filas: [{ tipo: "a", actor: "Andrés" }, { tipo: "b", actor: "Sistema" }, { tipo: "c", actor: "Sistema" }],
      total: 3,
    });
    expect(llamo(db, "rpc")[0].args).toEqual(["nombres_equipo", { rid: "r1" }]);
  });

  it("actividad sin poder leer los nombres no los inventa", async () => {
    const { ctx } = armar({ actividad: { data: [{ actor: "u1" }], count: 1 }, nombres_equipo: { data: null, error: { message: "x" } } });
    expect(await consultar(ctx, { tabla: "actividad" })).toEqual({ error: "No se pudo consultar." });
  });

  it("error de la base no lanza", async () => {
    const { ctx } = armar({ staff: { data: null, error: { message: "x" } } });
    expect(await consultar(ctx, { tabla: "staff" })).toEqual({ error: "No se pudo consultar." });
  });
});
