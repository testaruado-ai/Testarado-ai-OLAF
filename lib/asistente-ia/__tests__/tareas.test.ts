import { describe, expect, it } from "vitest";
import { dbFalsa } from "./db-falsa";
import { leerTareas } from "../tareas";
import type { Ctx } from "../tipos";

const dia = {
  momentos: [
    { momento: "apertura", tareas: [
      { texto: "Revisar refrigeradores", hecha: { por: "Edras", a_las: "2026-11-27T15:10:00Z" } },
      { texto: "Prender plancha", hecha: null },
    ] },
  ],
  extras: [
    { texto: "Revisar el inventario de lácteos", para_nombre: "Edras", al_area: false,
      hecha: { por: "Edras", a_las: "2026-11-27T18:50:00Z" }, aviso: { enviado: "2026-11-27T18:40:00Z", visto: null } },
  ],
};
const armar = (resp: Parameters<typeof dbFalsa>[0] = { tareas_del_dia: { data: dia } }) => {
  const db = dbFalsa(resp);
  const ctx = { tenant: { restaurant: { id: "r1", settings: { timezone: "America/Mexico_City" } } }, db, hoy: "2026-11-27" } as unknown as Ctx;
  return { db, ctx };
};
const rpcs = (db: ReturnType<typeof dbFalsa>) => db.llamadas.filter((l) => l.metodo === "rpc");

describe("leerTareas", () => {
  it("da por área lo hecho, lo pendiente y las extras con su estado, en hora local", async () => {
    const { ctx } = armar();
    const r = await leerTareas(ctx, { dia: null, area: "cocina" });
    expect(r).toEqual({
      dia: "2026-11-27",
      areas: [{
        area: "cocina",
        globales: "1 de 2",
        hechas: ["Revisar refrigeradores (Edras, 9:10 de la mañana)"],
        pendientes: ["Prender plancha"],
        extras: [{ texto: "Revisar el inventario de lácteos", para: "Edras", hecha: "Edras, 12:50 del mediodía", visto: "sin ver" }],
      }],
    });
  });

  it("sin área pide las 4 y usa el día pedido", async () => {
    const { ctx, db } = armar();
    await leerTareas(ctx, { dia: "2026-11-28", area: null });
    expect(rpcs(db).map((l) => (l.args[1] as { p_area: string; p_day: string }).p_area)).toEqual(["sala", "cocina", "barra", "loza"]);
    expect((rpcs(db)[0].args[1] as { p_day: string }).p_day).toBe("2026-11-28");
  });

  it("día mal escrito o área inventada caen a hoy y a las 4", async () => {
    const { ctx, db } = armar();
    await leerTareas(ctx, { dia: "mañana", area: "patio" });
    expect(rpcs(db)).toHaveLength(4);
    expect((rpcs(db)[0].args[1] as { p_day: string }).p_day).toBe("2026-11-27");
  });

  it("si la base falla, lo dice", async () => {
    const { ctx } = armar({ tareas_del_dia: { data: null, error: { message: "x" } } });
    expect(await leerTareas(ctx, { dia: null, area: "cocina" })).toEqual({ error: "No se pudo consultar." });
  });
});
