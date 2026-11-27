import { describe, expect, it } from "vitest";
import { hora } from "../ayudas";
import { consultar, SCHEMA_CONSULTAR } from "../consultar";
import type { Ctx } from "../tipos";
import { dbFalsa } from "./db-falsa";

const armar = (resp: Parameters<typeof dbFalsa>[0] = { staff: { data: [{ name: "Ana" }], count: 1 }, sales_days: { data: [], count: 0 } }) => {
  const db = dbFalsa(resp);
  const ctx = { tenant: { restaurant: { id: "r1", settings: { timezone: "America/Mexico_City" } } }, db, hoy: "2026-11-26" } as unknown as Ctx;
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

  it("ilike escapa comodines de en medio", async () => {
    const { db, ctx } = armar();
    await consultar(ctx, { tabla: "staff", filtros: [{ columna: "name", op: "ilike", valor: "10%_x" }] });
    expect(llamo(db, "ilike")[0].args).toEqual(["name", "%10\\%\\_x%"]);
  });

  // En vivo el modelo mandaba "%edras%" y se buscaba el texto literal: "No encuentro a Edras en el equipo".
  it("quita los comodines que pone el modelo en las orillas", async () => {
    const a = armar();
    await consultar(a.ctx, { tabla: "staff", filtros: [{ columna: "name", op: "ilike", valor: "%edras%" }] });
    expect(llamo(a.db, "ilike")[0].args).toEqual(["name", "%edras%"]);
    const b = armar({ attendance_marks: { data: [], count: 0 }, staff: { data: [{ id: "s1", name: "Edras" }] } });
    await consultar(b.ctx, { tabla: "attendance_marks", filtros: [{ columna: "persona", op: "ilike", valor: "%Edras%" }] });
    expect(llamo(b.db, "in")[0].args).toEqual(["staff_id", ["s1"]]);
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

  it("actividad se filtra por el nombre del empleado", async () => {
    const nombres = { data: [{ user_id: "u1", nombre: "Andrés" }, { user_id: "u2", nombre: "Edras" }] };
    const a = armar({ actividad: { data: [{ tipo: "a", actor: "u2" }], count: 1 }, nombres_equipo: nombres });
    expect(await consultar(a.ctx, { tabla: "actividad", filtros: [{ columna: "actor", op: "eq", valor: "edras" }] })).toEqual({
      filas: [{ tipo: "a", actor: "Edras" }],
      total: 1,
    });
    expect(llamo(a.db, "in")[0].args).toEqual(["actor", ["u2"]]);
    const b = armar({ actividad: { data: [], count: 0 }, nombres_equipo: nombres });
    expect(await consultar(b.ctx, { tabla: "actividad", filtros: [{ columna: "actor", op: "eq", valor: "Luis" }] })).toEqual({
      error: "No hay nadie del equipo con ese nombre.",
    });
  });

  it("turnos, asistencia y nómina se filtran por el nombre del empleado", async () => {
    const staff = { data: [{ id: "s1", name: "Edras" }, { id: "s2", name: "Luis" }] };
    const a = armar({ attendance_marks: { data: [], count: 0 }, staff });
    await consultar(a.ctx, { tabla: "attendance_marks", filtros: [{ columna: "persona", op: "eq", valor: "Edras" }] });
    expect(llamo(a.db, "in")[0].args).toEqual(["staff_id", ["s1"]]);
    const b = armar({ staff });
    expect(await consultar(b.ctx, { tabla: "shifts", filtros: [{ columna: "persona", op: "eq", valor: "Ana" }] })).toEqual({
      error: "No hay nadie del equipo con ese nombre.",
    });
    expect(await consultar(b.ctx, { tabla: "shifts", orden: { columna: "persona", asc: true } })).toEqual({ error: "Columna no permitida: persona." });
    expect(await consultar(b.ctx, { tabla: "sales_days", filtros: [{ columna: "persona", op: "eq", valor: "Edras" }] })).toEqual({
      error: "Columna no permitida: persona.",
    });
  });

  // El modelo nunca ve UTC: contestaba "18:50 UTC, 12:50 en tu hora".
  it("las fechas con hora llegan en la hora del restaurante; días y horas solas no se tocan", async () => {
    const { ctx } = armar({
      attendance_marks: { data: [{ at: "2026-11-27T18:50:00.123+00:00", day: "2026-11-27", staff: { name: "Edras" } }], count: 1 },
    });
    expect(await consultar(ctx, { tabla: "attendance_marks" })).toEqual({
      filas: [{ at: "vie 27 nov, 12:50 del mediodía", day: "2026-11-27", staff: { name: "Edras" } }],
      total: 1,
    });
    const s = armar({ shifts: { data: [{ day: "2026-11-28", starts_at: "07:00:00" }], count: 1 } });
    expect(await consultar(s.ctx, { tabla: "shifts" })).toEqual({ filas: [{ day: "2026-11-28", starts_at: "07:00:00" }], total: 1 });
  });

  it("una fecha sola en una columna con hora cuenta el día laboral completo (6:00 a 6:00)", async () => {
    const { db, ctx } = armar();
    await consultar(ctx, { tabla: "attendance_marks", filtros: [{ columna: "at", op: "gte", valor: "2026-11-23" }, { columna: "at", op: "lte", valor: "2026-11-27" }] });
    expect(llamo(db, "gte")[0].args).toEqual(["at", "2026-11-23T06:00:00-06:00"]);
    expect(llamo(db, "lte")[0].args).toEqual(["at", "2026-11-28T05:59:59.999-06:00"]);
    const e = armar();
    await consultar(e.ctx, { tabla: "attendance_marks", filtros: [{ columna: "at", op: "eq", valor: "2026-11-27" }, { columna: "day", op: "eq", valor: "2026-11-27" }] });
    expect(llamo(e.db, "gte")[0].args).toEqual(["at", "2026-11-27T06:00:00-06:00"]);
    expect(llamo(e.db, "lte")[0].args).toEqual(["at", "2026-11-28T05:59:59.999-06:00"]);
    expect(llamo(e.db, "eq").map((l) => l.args)).toContainEqual(["day", "2026-11-27"]);
  });

  it("error de la base no lanza", async () => {
    const { ctx } = armar({ staff: { data: null, error: { message: "x" } } });
    expect(await consultar(ctx, { tabla: "staff" })).toEqual({ error: "No se pudo consultar." });
  });
});

describe("hora", () => {
  it("la dice como en la plática, en la hora del restaurante", () => {
    const tz = "America/Mexico_City";
    expect(hora("2026-11-27T06:30:00Z", tz)).toBe("12:30 de la madrugada");
    expect(hora("2026-11-27T15:05:00Z", tz)).toBe("9:05 de la mañana");
    expect(hora("2026-11-27T18:50:00Z", tz)).toBe("12:50 del mediodía");
    expect(hora("2026-11-27T22:15:00Z", tz)).toBe("4:15 de la tarde");
    expect(hora("2026-11-28T03:00:00Z", tz)).toBe("9:00 de la noche");
  });
});
