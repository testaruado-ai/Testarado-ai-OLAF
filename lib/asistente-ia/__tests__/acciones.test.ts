import { describe, expect, it } from "vitest";
import { ACCIONES, encabezado } from "../acciones";
import { AREAS as AREAS_FALTANTES } from "@/components/faltantes/types";
import { COLORS } from "@/components/vinos/order-text";
import { normalizar } from "../nombres";
import type { Ctx } from "../tipos";
import { dbFalsa } from "./db-falsa";

const armar = (resp: Parameters<typeof dbFalsa>[0]) => {
  const db = dbFalsa(resp);
  const ctx = { tenant: { restaurant: { id: "r1" }, membership: { display_name: "Andrés" } }, db, hoy: "2026-11-26" } as unknown as Ctx;
  return { db, ctx };
};
const llamo = (db: ReturnType<typeof dbFalsa>, m: string) => db.llamadas.filter((l) => l.metodo === m);
const acc = (t: keyof typeof ACCIONES) => ACCIONES[t]!;

describe("acciones del asistente", () => {
  it("normalizar quita acentos", () => {
    expect(normalizar(" José ")).toBe("jose");
  });

  it("encabezado con y sin nombre", () => {
    expect(encabezado("Andrés")).toBe("Andrés, ¿está bien?");
    expect(encabezado(null)).toBe("¿Está bien?");
  });

  it("persona ambigua regresa opciones", async () => {
    const { ctx } = armar({ staff: { data: [{ id: "1", name: "Luis Pérez" }, { id: "2", name: "Luis Mora" }] } });
    expect(await acc("tarea_extra").proponer(ctx, { persona: "Luis", dia: "2026-11-27", texto: "X" })).toEqual({
      ok: false,
      mensaje: "Hay 2 con ese nombre: ¿cuál?",
      opciones: ["Luis Pérez", "Luis Mora"],
    });
  });

  it("no asigna a quien ya no trabaja", async () => {
    const { db, ctx } = armar({ staff: { data: [] } });
    expect(await acc("tarea_extra").proponer(ctx, { persona: "Edras", dia: "2026-11-27", texto: "X" })).toEqual({
      ok: false,
      mensaje: "No encontré a nadie activo con ese nombre.",
    });
    expect(llamo(db, "eq").some((l) => l.args[0] === "active" && l.args[1] === true)).toBe(true);
  });

  it("tarea extra arma texto y datos", async () => {
    const { ctx } = armar({ staff: { data: [{ id: "s1", name: "Edras" }] } });
    const r = await acc("tarea_extra").proponer(ctx, { persona: "edras", dia: "2026-11-27", texto: "Limpiar cámara" });
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.propuesta.texto).toBe("Andrés, ¿está bien? Tarea extra para Edras, vie 27 nov: Limpiar cámara");
    expect(r.propuesta.datos).toEqual({ staff_id: "s1", day: "2026-11-27", texto: "Limpiar cámara" });
  });

  it("ejecutar tarea extra llama asignar_extra", async () => {
    const a = armar({ asignar_extra: { data: "id" } });
    const datos = { staff_id: "s1", day: "2026-11-27", texto: "Limpiar cámara" };
    expect(await acc("tarea_extra").ejecutar(a.ctx, datos)).toEqual({ ok: true });
    expect(llamo(a.db, "rpc")[0].args).toEqual(["asignar_extra", { p_restaurant: "r1", p_staff: "s1", p_day: "2026-11-27", p_texto: "Limpiar cámara" }]);
    const b = armar({ asignar_extra: { data: null, error: { message: "no" } } });
    expect(await acc("tarea_extra").ejecutar(b.ctx, datos)).toEqual({ ok: false });
  });

  it("datos inventados no ejecutan", async () => {
    const { db, ctx } = armar({});
    expect(await acc("tarea_extra").ejecutar(ctx, { staff_id: 5 })).toEqual({ ok: false });
    expect(llamo(db, "rpc")).toHaveLength(0);
  });

  it("proveedor borrar avisa lo afectado", async () => {
    const { ctx } = armar({ suppliers: { data: [{ id: "p1", name: "Distribuidora" }] }, products: { data: null, count: 12 }, wines: { data: null, count: 3 } });
    const r = await acc("proveedor").proponer(ctx, { operacion: "borrar", nombre: "Distribuidora", nuevo_nombre: null, telefono: null, email: null });
    expect(r.ok && r.propuesta.texto).toContain("12 productos y 3 vinos se quedan sin proveedor");
  });

  it("vino con pedidos no ofrece borrar", async () => {
    const { ctx } = armar({ wines: { data: [{ id: "w1", name: "Malbec", winery: null, grape: null, color: "tinto" }] }, wine_order_lines: { data: null, count: 2 } });
    const r = await acc("vino").proponer(ctx, { operacion: "borrar", nombre: "Malbec" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.propuesta.datos).toMatchObject({ operacion: "editar", id: "w1", on_list: false });
    expect(r.propuesta.texto).toContain("Ya tiene pedidos");
  });

  it("vino rechaza precio", () => {
    const props = Object.keys((acc("vino").schema as { properties: object }).properties);
    for (const k of ["precio", "costo", "stock"]) expect(props).not.toContain(k);
  });

  it("editar vino dice en español qué cambia", async () => {
    const { ctx } = armar({ wines: { data: [{ id: "w1", name: "Malbec", winery: "Catena", grape: null, color: "tinto" }] } });
    const r = await acc("vino").proponer(ctx, { operacion: "editar", nombre: "Malbec", nuevo_nombre: "Malbec Reserva", bodega: null, uva: "Malbec", color: null, en_carta: false });
    expect(r.ok && r.propuesta.detalle).toEqual(["Nombre: Malbec Reserva", "Uva: Malbec", "En carta: no"]);
  });

  it("editar vino sin cambios no propone", async () => {
    const { ctx } = armar({ wines: { data: [{ id: "w1", name: "Malbec", winery: null, grape: null, color: "tinto" }] } });
    const r = await acc("vino").proponer(ctx, { operacion: "editar", nombre: "Malbec", nuevo_nombre: null, bodega: null, uva: null, color: "tinto", en_carta: null });
    expect(r).toEqual({ ok: false, mensaje: "No hay nada que cambiar." });
  });

  it("color del vino es la lista de tipos", () => {
    const color = (acc("vino").schema as { properties: { color: { anyOf: { enum?: unknown[] }[] } } }).properties.color.anyOf[0].enum;
    expect(color).toEqual(COLORS.map((c) => c.key));
  });

  it("alta de proveedor muestra teléfono y correo", async () => {
    const { ctx } = armar({});
    const r = await acc("proveedor").proponer(ctx, { operacion: "alta", nombre: "Pescados Lupita", nuevo_nombre: null, telefono: "5512345678", email: null });
    expect(r.ok && r.propuesta.detalle).toEqual(["Teléfono: 5512345678"]);
  });

  it("editar proveedor dice los cambios en español", async () => {
    const { ctx } = armar({ suppliers: { data: [{ id: "p1", name: "Lupita" }] } });
    const r = await acc("proveedor").proponer(ctx, { operacion: "editar", nombre: "Lupita", nuevo_nombre: "Pescados Lupita", telefono: "55", email: "a@b.mx" });
    expect(r.ok && r.propuesta.detalle).toEqual(["Nombre: Pescados Lupita", "Teléfono: 55", "Email: a@b.mx"]);
  });

  it("0 filas es fallo", async () => {
    const { ctx } = armar({ shortages: { data: [] } });
    expect(await acc("faltante").ejecutar(ctx, { ids: ["a"], estado: "aprobado" })).toEqual({ ok: false });
  });

  it("faltante que ya cambió de estado no se regresa", async () => {
    const { db, ctx } = armar({ shortages: { data: [] } }); // 0 filas: ya no estaba en "aprobado"
    expect(await acc("faltante").ejecutar(ctx, { ids: ["a"], estado: "pedido" })).toEqual({ ok: false });
    expect(llamo(db, "eq").map((l) => l.args)).toContainEqual(["status", "aprobado"]);
  });

  it("faltantes de un área en una tarjeta", async () => {
    const filas = [1, 2, 3].map((n) => ({ id: `f${n}`, description: `Limón ${n}`, area: "barra" }));
    const { db, ctx } = armar({ shortages: { data: filas } });
    const r = await acc("faltante").proponer(ctx, { descripcion: null, area: "barra", estado: "aprobado" });
    expect(r.ok && r.propuesta.detalle).toHaveLength(3);
    if (!r.ok) return;
    const ej = armar({ shortages: { data: [{ id: "f1" }, { id: "f2" }, { id: "f3" }] } });
    expect(await acc("faltante").ejecutar(ej.ctx, r.propuesta.datos)).toEqual({ ok: true });
    expect(llamo(ej.db, "in")[0].args).toEqual(["id", ["f1", "f2", "f3"]]);
    expect(llamo(db, "update")).toHaveLength(0);
  });

  it("nota de más de 200 se rechaza", async () => {
    const { ctx } = armar({});
    expect((await acc("nota").proponer(ctx, { operacion: "recordar", texto: "x".repeat(201) })).ok).toBe(false);
  });

  it("faltantes de limpieza y enum de áreas de faltantes", async () => {
    const { ctx } = armar({ shortages: { data: [{ id: "f1", description: "Cloro", area: "limpieza" }, { id: "f2", description: "Jabón", area: "limpieza" }] } });
    const r = await acc("faltante").proponer(ctx, { descripcion: null, area: "limpieza", estado: "aprobado" });
    expect(r.ok && r.propuesta.detalle).toHaveLength(2);
    const enumArea = (acc("faltante").schema as { properties: { area: { anyOf: { enum?: unknown[] }[] } } }).properties.area.anyOf[0].enum;
    expect(enumArea).toEqual(AREAS_FALTANTES.map((a) => a.key));
  });

  it("ningún schema mezcla enum con type arreglo", () => {
    const malos: string[] = [];
    const ver = (n: unknown, ruta: string): void => {
      if (!n || typeof n !== "object") return;
      const o = n as Record<string, unknown>;
      if (o.enum && Array.isArray(o.type)) malos.push(ruta);
      Object.entries((o.properties as object) ?? {}).forEach(([k, v]) => ver(v, `${ruta}.${k}`));
      ver(o.items, `${ruta}[]`);
      ((o.anyOf as unknown[]) ?? []).forEach((v, i) => ver(v, `${ruta}|${i}`));
    };
    Object.entries(ACCIONES).forEach(([k, a]) => ver(a!.schema, k));
    expect(malos).toEqual([]);
  });

  // La API rechaza (400) más de 16 parámetros con unión (type arreglo o anyOf) entre los schemas estrictos.
  // Se deja 1 de margen por el `modulo` del formato de salida.
  it("los schemas estrictos no pasan de 15 parámetros con unión", () => {
    let n = 0;
    const ver = (x: unknown): void => {
      if (!x || typeof x !== "object") return;
      const o = x as Record<string, unknown>;
      Object.values((o.properties as object) ?? {}).forEach((p) => {
        const q = p as Record<string, unknown>;
        if (Array.isArray(q.type) || q.anyOf) n++;
        ver(q);
      });
      ver(o.items);
    };
    Object.values(ACCIONES).forEach((a) => ver(a!.schema));
    expect(n).toBeLessThanOrEqual(15);
  });

  it("error de lectura no se disfraza de no encontrado", async () => {
    const { ctx } = armar({ suppliers: { data: [{ id: "p1", name: "Distribuidora" }] }, products: { data: null, error: { message: "x" } }, wines: { data: null, count: 3 } });
    expect(await acc("proveedor").proponer(ctx, { operacion: "borrar", nombre: "Distribuidora", nuevo_nombre: null, telefono: null, email: null })).toEqual({
      ok: false,
      mensaje: "No pude revisar eso. Intenta de nuevo.",
    });
  });
});

describe("vino recibido", () => {
  const pedidos = {
    wine_orders: { data: [
      { id: "o2", supplier_id: "p2", ordered_on: "2026-11-25", wine_order_lines: [{ id: "l4", wine_id: "w1", qty: 3, received_at: null }] },
      { id: "o1", supplier_id: "p1", ordered_on: "2026-11-20", wine_order_lines: [
        { id: "l1", wine_id: "w1", qty: 6, received_at: null }, { id: "l2", wine_id: "w2", qty: 1, received_at: null }, { id: "l3", wine_id: "w3", qty: 2, received_at: "2026-11-21T10:00:00Z" },
      ] },
    ] },
    wines: { data: [{ id: "w1", name: "Malbec" }, { id: "w2", name: "Merlot" }, { id: "w3", name: "Rioja" }] },
    suppliers: { data: [{ id: "p1", name: "TerraMondo" }, { id: "p2", name: "La Europea" }] },
  };

  it("un vino en dos pedidos pregunta cuál", async () => {
    expect(await acc("vino_recibido").proponer(armar(pedidos).ctx, { vino: "malbec", proveedor: "", fecha: "" })).toEqual({
      ok: false,
      mensaje: "Está en 2 pedidos en camino: ¿cuál?",
      opciones: ["La Europea, mié 25 nov", "TerraMondo, vie 20 nov"],
    });
  });

  it("vino de un proveedor", async () => {
    const r = await acc("vino_recibido").proponer(armar(pedidos).ctx, { vino: "Malbec", proveedor: "terra", fecha: "" });
    expect(r.ok && r.propuesta).toMatchObject({ texto: "Andrés, ¿está bien? Marcar como recibido 1 vino del pedido TerraMondo, vie 20 nov", datos: { ids: ["l1"] }, detalle: ["Malbec — 6 botellas"] });
  });

  it("todo un pedido: solo lo que sigue en camino", async () => {
    const r = await acc("vino_recibido").proponer(armar(pedidos).ctx, { vino: "", proveedor: "", fecha: "2026-11-20" });
    expect(r.ok && r.propuesta.datos).toEqual({ ids: ["l1", "l2"] });
    expect(r.ok && r.propuesta.detalle).toEqual(["Malbec — 6 botellas", "Merlot — 1 botella"]);
    expect(await acc("vino_recibido").proponer(armar(pedidos).ctx, { vino: "Rioja", proveedor: "", fecha: "" })).toEqual({ ok: false, mensaje: "No hay vinos en camino que coincidan." });
  });

  it("ejecutar marca recibido solo lo que sigue en camino", async () => {
    const { db, ctx } = armar({ wine_order_lines: { data: [{ id: "l1" }] } });
    expect(await acc("vino_recibido").ejecutar(ctx, { ids: ["l1", "l2"] })).toEqual({ ok: true });
    expect(llamo(db, "update")[0].args[0]).toEqual({ received_at: expect.any(String) });
    expect(llamo(db, "in")[0].args).toEqual(["id", ["l1", "l2"]]);
    expect(llamo(db, "is")[0].args).toEqual(["received_at", null]);
    expect(await acc("vino_recibido").ejecutar(ctx, { ids: [] })).toEqual({ ok: false });
  });
});
