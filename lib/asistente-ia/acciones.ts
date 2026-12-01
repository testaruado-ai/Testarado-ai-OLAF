import { AREAS as AREAS_FALTANTES } from "@/components/faltantes/types";
import { AREAS_TAREAS } from "@/components/tareas/types";
import { COLORS } from "@/components/vinos/order-text";
import { validarVino } from "@/components/vinos/vino";
import { num } from "@/lib/format";
import { ASISTENCIA, CORTE, GASTO, PAGO } from "./acciones-finanzas";
import { cambio, diaCorto, dueno, encabezado, esDia, esFallo, falla, nulo, nuloEnum, NOK, obj, opt, schema, sdb, txt, uno } from "./ayudas";
import { ErrorLectura, leer, normalizar } from "./nombres";
import { PEDIDO, SEMANA, TURNO } from "./acciones-turnos";
import type { Accion, Tipo } from "./tipos";

export { encabezado };

const OPERACIONES = ["alta", "editar", "borrar"];

/** "Etiqueta: valor" por cada valor que se va a escribir; la tarjeta es lo único que Andrés revisa antes del Sí. */
const conDetalle = (campos: [string, unknown][]): { detalle?: string[] } => {
  const detalle = campos.filter(([, v]) => v != null).map(([k, v]) => `${k}: ${v === true ? "sí" : v === false ? "no" : v}`);
  return detalle.length ? { detalle } : {};
};

const tareaExtra: Accion = {
  tipo: "tarea_extra",
  descripcion: "Proponer una tarea extra para una persona activa en un día.",
  schema: schema({ persona: { type: "string" }, dia: { type: "string", description: "YYYY-MM-DD" }, texto: { type: "string" } }),
  async proponer(ctx, input) {
    const i = obj(input);
    const texto = txt(i?.texto);
    if (!i || !txt(i.persona) || !esDia(i.dia) || !texto) return falla("Faltan datos: persona, día y texto.");
    const p = await uno(ctx, "persona", String(i.persona), "No encontré a nadie activo con ese nombre.");
    if (esFallo(p)) return p;
    return {
      ok: true,
      propuesta: {
        tipo: "tarea_extra",
        texto: `${encabezado(dueno(ctx))} Tarea extra para ${p.nombre}, ${diaCorto(i.dia)}: ${texto}`,
        datos: { staff_id: p.id, day: i.dia, texto },
      },
    };
  },
  async ejecutar(ctx, datos) {
    const d = obj(datos);
    if (!d || !txt(d.staff_id) || !esDia(d.day) || !txt(d.texto)) return NOK;
    const { error } = await sdb(ctx).rpc("asignar_extra", { p_restaurant: ctx.tenant.restaurant.id, p_staff: d.staff_id, p_day: d.day, p_texto: d.texto });
    return { ok: !error };
  },
};

const AREAS = AREAS_TAREAS.map((a) => a.key as string);
const avisoArea: Accion = {
  tipo: "aviso_area",
  descripcion: "Proponer un aviso para toda un área.",
  schema: schema({ area: { type: "string", enum: AREAS }, texto: { type: "string" } }),
  async proponer(ctx, input) {
    const i = obj(input);
    const texto = txt(i?.texto);
    const area = AREAS_TAREAS.find((a) => a.key === i?.area);
    if (!area || !texto) return falla("Faltan datos: área y texto.");
    return { ok: true, propuesta: { tipo: "aviso_area", texto: `${encabezado(dueno(ctx))} Aviso para ${area.label}: ${texto}`, datos: { area: area.key, texto } } };
  },
  async ejecutar(ctx, datos) {
    const d = obj(datos);
    if (!d || !AREAS.includes(d.area as string) || !txt(d.texto)) return NOK;
    const { error } = await sdb(ctx).rpc("avisar_area", { p_restaurant: ctx.tenant.restaurant.id, p_area: d.area, p_texto: d.texto });
    return { ok: !error };
  },
};

// capturado → aprobado → pedido → resuelto
const ANTERIOR: Record<string, string> = { aprobado: "capturado", pedido: "aprobado", resuelto: "pedido" };
const faltante: Accion = {
  tipo: "faltante",
  descripcion: "Pasar faltantes al siguiente estado: por descripción, o todos los de un área.",
  schema: schema({ descripcion: nulo("string"), area: nuloEnum(AREAS_FALTANTES.map((a) => a.key as string)), estado: { type: "string", enum: Object.keys(ANTERIOR) } }),
  async proponer(ctx, input) {
    const i = obj(input);
    const estado = typeof i?.estado === "string" ? i.estado : "";
    const desc = txt(i?.descripcion);
    const area = txt(i?.area);
    if (!ANTERIOR[estado] || (!desc && !area)) return falla("Dime qué faltante y a qué estado.");
    let q = sdb(ctx).from("shortages").select("id, description, area").eq("restaurant_id", ctx.tenant.restaurant.id).eq("status", ANTERIOR[estado]);
    if (area) q = q.eq("area", area);
    const { data } = leer(await q);
    let filas = (data ?? []) as { id: string; description: string }[];
    if (desc) {
      const n = normalizar(desc);
      const exactas = filas.filter((f) => normalizar(f.description) === n);
      filas = exactas.length ? exactas : filas.filter((f) => normalizar(f.description).includes(n));
      if (filas.length > 1) return falla(`Hay ${filas.length} con ese nombre: ¿cuál?`, filas.map((f) => f.description));
    }
    if (filas.length === 0) return falla(`No hay faltantes en "${ANTERIOR[estado]}" que coincidan.`);
    return {
      ok: true,
      propuesta: {
        tipo: "faltante",
        texto: `${encabezado(dueno(ctx))} Pasar ${filas.length === 1 ? "1 faltante" : `${filas.length} faltantes`} a ${estado}`,
        datos: { ids: filas.map((f) => f.id), estado },
        detalle: filas.map((f) => f.description),
      },
    };
  },
  async ejecutar(ctx, datos) {
    const d = obj(datos);
    const ids = d?.ids;
    if (!d || !ANTERIOR[d.estado as string] || !Array.isArray(ids) || ids.length === 0 || !ids.every((x) => typeof x === "string")) return NOK;
    // Solo desde el estado anterior: una tarjeta vieja no regresa un faltante que ya avanzó.
    const t = sdb(ctx).from("shortages").update({ status: d.estado }).in("id", ids).eq("restaurant_id", ctx.tenant.restaurant.id);
    return cambio(await t.eq("status", ANTERIOR[d.estado as string]).select("id"));
  },
};

const proveedor: Accion = {
  tipo: "proveedor",
  descripcion: "Dar de alta, editar o borrar un proveedor (nombre, teléfono, correo).",
  schema: schema({ operacion: { type: "string", enum: OPERACIONES }, nombre: { type: "string" }, nuevo_nombre: nulo("string"), telefono: nulo("string"), email: nulo("string") }),
  async proponer(ctx, input) {
    const i = obj(input);
    const nombre = txt(i?.nombre);
    const [nuevo, phone, email] = [opt(i?.nuevo_nombre), opt(i?.telefono), opt(i?.email)];
    if (!i || !nombre || nuevo === undefined || phone === undefined || email === undefined) return falla("Dime el nombre del proveedor.");
    const enc = encabezado(dueno(ctx));
    if (i.operacion === "alta") {
      return {
        ok: true,
        propuesta: { tipo: "proveedor", texto: `${enc} Agregar proveedor ${nombre}`, datos: { operacion: "alta", name: nombre, phone, email }, ...conDetalle([["Teléfono", phone], ["Email", email]]) },
      };
    }
    if (i.operacion !== "editar" && i.operacion !== "borrar") return falla("Operación no válida.");
    const p = await uno(ctx, "proveedor", nombre, "No encontré ese proveedor.");
    if (esFallo(p)) return p;
    if (i.operacion === "borrar") {
      const cuenta = async (t: string) => leer(await sdb(ctx).from(t).select("id", { count: "exact", head: true }).eq("supplier_id", p.id)).count ?? 0;
      const [prods, vinos] = [await cuenta("products"), await cuenta("wines")];
      const aviso = prods + vinos > 0 ? `: ${prods} productos y ${vinos} vinos se quedan sin proveedor` : "";
      return { ok: true, propuesta: { tipo: "proveedor", texto: `${enc} Borrar proveedor ${p.nombre}${aviso}`, datos: { operacion: "borrar", id: p.id } } };
    }
    const cambios = { ...(nuevo && { name: nuevo }), ...(phone && { phone }), ...(email && { email }) };
    if (!Object.keys(cambios).length) return falla("No hay nada que cambiar.");
    return {
      ok: true,
      propuesta: { tipo: "proveedor", texto: `${enc} Editar proveedor ${p.nombre}`, datos: { operacion: "editar", id: p.id, cambios }, ...conDetalle([["Nombre", nuevo], ["Teléfono", phone], ["Email", email]]) },
    };
  },
  async ejecutar(ctx, datos) {
    const d = obj(datos);
    if (!d) return NOK;
    const t = sdb(ctx).from("suppliers");
    const r = ctx.tenant.restaurant.id;
    if (d.operacion === "alta") {
      if (!txt(d.name)) return NOK;
      return cambio(await t.insert({ restaurant_id: r, name: d.name, phone: txt(d.phone), email: txt(d.email) }).select("id"));
    }
    if (!txt(d.id)) return NOK;
    if (d.operacion === "borrar") return cambio(await t.delete().eq("id", d.id).eq("restaurant_id", r).select("id"));
    const c = obj(d.cambios);
    const cambios = c && Object.fromEntries((["name", "phone", "email"] as const).filter((k) => txt(c[k])).map((k) => [k, txt(c[k])]));
    if (d.operacion !== "editar" || !cambios || !Object.keys(cambios).length) return NOK;
    return cambio(await t.update(cambios).eq("id", d.id).eq("restaurant_id", r).select("id"));
  },
};

type FilaVino = { id: string; name: string; winery: string | null; grape: string | null; color: string | null };
/** Campos del vino que quedan distintos de `antes`, con su etiqueta (null = no cambia). */
const camposVino = (v: Omit<FilaVino, "id">, antes: Partial<FilaVino>): [string, unknown][] =>
  ([["Nombre", "name"], ["Bodega", "winery"], ["Uva", "grape"], ["Color", "color"]] as const).map(([e, k]) => [e, v[k] !== (antes[k] ?? null) ? v[k] : null]);
const vino: Accion = {
  tipo: "vino",
  descripcion: "Dar de alta, editar o borrar un vino (sin precios ni existencias).",
  schema: schema({
    operacion: { type: "string", enum: OPERACIONES },
    nombre: { type: "string" },
    nuevo_nombre: nulo("string"),
    bodega: nulo("string"),
    uva: nulo("string"),
    color: nuloEnum(COLORS.map((c) => c.key)),
    en_carta: nulo("boolean"),
  }),
  async proponer(ctx, input) {
    const i = obj(input);
    const nombre = txt(i?.nombre);
    const [nuevo, bodega, uva, color] = [opt(i?.nuevo_nombre), opt(i?.bodega), opt(i?.uva), opt(i?.color)];
    if (!i || !nombre || [nuevo, bodega, uva, color].includes(undefined)) return falla("Dime el nombre del vino.");
    const enCarta = typeof i.en_carta === "boolean" ? i.en_carta : null;
    const enc = encabezado(dueno(ctx));
    const { data } = leer(await sdb(ctx).from("wines").select("id, name, winery, grape, color").eq("restaurant_id", ctx.tenant.restaurant.id));
    const todos = (data ?? []) as FilaVino[];
    const form = (base: Partial<FilaVino>, otros: FilaVino[]) =>
      validarVino({ color: color ?? base.color ?? "", name: nuevo ?? base.name ?? nombre, winery: bodega ?? base.winery ?? "", grape: uva ?? base.grape ?? "" }, otros);
    if (i.operacion === "alta") {
      const v = form({ name: nombre }, todos);
      if (!v.ok) return falla(v.error);
      return {
        ok: true,
        propuesta: { tipo: "vino", texto: `${enc} Agregar el vino ${v.value.name}`, datos: { operacion: "alta", valores: v.value }, ...conDetalle(camposVino(v.value, { name: v.value.name })) },
      };
    }
    if (i.operacion !== "editar" && i.operacion !== "borrar") return falla("Operación no válida.");
    const p = await uno(ctx, "vino", nombre, "No encontré ese vino.");
    if (esFallo(p)) return p;
    const actual = todos.find((w) => w.id === p.id) ?? { id: p.id, name: p.nombre };
    if (i.operacion === "borrar") {
      const { count } = leer(await sdb(ctx).from("wine_order_lines").select("id", { count: "exact", head: true }).eq("wine_id", p.id));
      if (!count) return { ok: true, propuesta: { tipo: "vino", texto: `${enc} Borrar el vino ${p.nombre}`, datos: { operacion: "borrar", id: p.id } } };
      return {
        ok: true,
        propuesta: { tipo: "vino", texto: `${enc} Ya tiene pedidos, no se puede borrar. ¿Quito de la carta ${p.nombre}?`, datos: { operacion: "editar", id: p.id, on_list: false } },
      };
    }
    const v = form(actual, todos.filter((w) => w.id !== p.id));
    if (!v.ok) return falla(v.error);
    const det = conDetalle([...camposVino(v.value, actual), ["En carta", enCarta]]);
    if (!det.detalle) return falla("No hay nada que cambiar.");
    return {
      ok: true,
      propuesta: { tipo: "vino", texto: `${enc} Editar el vino ${p.nombre}`, datos: { operacion: "editar", id: p.id, valores: v.value, ...(enCarta !== null && { on_list: enCarta }) }, ...det },
    };
  },
  async ejecutar(ctx, datos) {
    const d = obj(datos);
    if (!d) return NOK;
    const t = sdb(ctx).from("wines");
    const r = ctx.tenant.restaurant.id;
    if (d.operacion === "alta") {
      const v = obj(d.valores);
      if (!v || !txt(v.name)) return NOK;
      return cambio(await t.insert({ restaurant_id: r, color: txt(v.color), name: v.name, winery: txt(v.winery), grape: txt(v.grape), on_list: false, cost: null }).select("id"));
    }
    if (!txt(d.id)) return NOK;
    if (d.operacion === "borrar") return cambio(await t.delete().eq("id", d.id).eq("restaurant_id", r).select("id"));
    const v = obj(d.valores);
    const cambios = {
      ...(v && txt(v.name) && { color: txt(v.color), name: v.name, winery: txt(v.winery), grape: txt(v.grape) }),
      ...(typeof d.on_list === "boolean" && { on_list: d.on_list }),
    };
    if (d.operacion !== "editar" || !Object.keys(cambios).length) return NOK;
    return cambio(await t.update(cambios).eq("id", d.id).eq("restaurant_id", r).select("id"));
  },
};

const vinoRecibido: Accion = {
  tipo: "vino_recibido",
  descripcion: 'Marcar como recibidos vinos de los pedidos en camino, como Vinos → Recibir: un vino, o todo un pedido por proveedor y/o fecha. "" = no lo dijo.',
  schema: schema({ vino: { type: "string" }, proveedor: { type: "string" }, fecha: { type: "string", description: "YYYY-MM-DD del pedido" } }),
  async proponer(ctx, input) {
    const i = obj(input);
    const [nombre, prov, fecha] = [txt(i?.vino), txt(i?.proveedor), txt(i?.fecha)];
    if (!nombre && !prov && !fecha) return falla("Dime qué vino o de qué pedido.");
    if (fecha && !esDia(fecha)) return falla("La fecha del pedido no es válida.");
    const rid = ctx.tenant.restaurant.id;
    // Los mismos pedidos que muestra Vinos: los 10 más recientes.
    const { data: pedidos } = leer(
      await ctx.db.from("wine_orders").select("id, supplier_id, ordered_on, wine_order_lines(id, wine_id, qty, received_at)").eq("restaurant_id", rid)
        .order("ordered_on", { ascending: false }).order("created_at", { ascending: false }).limit(10),
    );
    const { data: vinos } = leer(await ctx.db.from("wines").select("id, name").eq("restaurant_id", rid));
    const { data: provs } = leer(await ctx.db.from("suppliers").select("id, name").eq("restaurant_id", rid));
    const nombreVino = new Map((vinos ?? []).map((w) => [w.id, w.name]));
    const nombreProv = new Map((provs ?? []).map((s) => [s.id, s.name]));
    const deProv = (o: { supplier_id: string | null }) => (o.supplier_id && nombreProv.get(o.supplier_id)) || "Sin proveedor";
    let lineas = (pedidos ?? [])
      .filter((o) => (!fecha || o.ordered_on === fecha) && (!prov || normalizar(deProv(o)).includes(normalizar(prov))))
      .flatMap((o) => o.wine_order_lines.filter((l) => l.received_at === null).map((l) => ({ ...l, pedido: o, vino: nombreVino.get(l.wine_id) ?? "Vino eliminado" })));
    if (nombre) {
      const n = normalizar(nombre);
      const exactas = lineas.filter((l) => normalizar(l.vino) === n);
      lineas = exactas.length ? exactas : lineas.filter((l) => normalizar(l.vino).includes(n));
      const distintos = [...new Set(lineas.map((l) => l.vino))];
      if (distintos.length > 1) return falla(`Hay ${distintos.length} vinos en camino con ese nombre: ¿cuál?`, distintos);
    }
    if (lineas.length === 0) return falla("No hay vinos en camino que coincidan.");
    const etiqueta = (o: { supplier_id: string | null; ordered_on: string }) => `${deProv(o)}, ${diaCorto(o.ordered_on)}`;
    const ped = [...new Map(lineas.map((l) => [l.pedido.id, l.pedido])).values()];
    if (ped.length > 1) return falla(`Está en ${ped.length} pedidos en camino: ¿cuál?`, ped.map(etiqueta));
    return {
      ok: true,
      propuesta: {
        tipo: "vino_recibido",
        texto: `${encabezado(dueno(ctx))} Marcar como recibido${lineas.length === 1 ? " 1 vino" : `s ${lineas.length} vinos`} del pedido ${etiqueta(ped[0])}`,
        datos: { ids: lineas.map((l) => l.id) },
        detalle: lineas.map((l) => `${l.vino} — ${num(l.qty)} ${l.qty === 1 ? "botella" : "botellas"}`),
      },
    };
  },
  async ejecutar(ctx, datos) {
    const ids = obj(datos)?.ids;
    if (!Array.isArray(ids) || ids.length === 0 || !ids.every((x) => typeof x === "string")) return NOK;
    // Solo los que siguen en camino: el trigger suma esas botellas a las existencias una sola vez.
    const t = sdb(ctx).from("wine_order_lines").update({ received_at: new Date().toISOString() }).in("id", ids).eq("restaurant_id", ctx.tenant.restaurant.id);
    return cambio(await t.is("received_at", null).select("id"));
  },
};

const nota: Accion = {
  tipo: "nota",
  descripcion: "Guardar una nota para recordar (máx. 200 caracteres) o borrar una guardada.",
  schema: schema({ operacion: { type: "string", enum: ["recordar", "olvidar"] }, texto: { type: "string" } }),
  async proponer(ctx, input) {
    const i = obj(input);
    const texto = txt(i?.texto);
    if (!texto) return falla("Dime qué nota.");
    const enc = encabezado(dueno(ctx));
    if (i?.operacion === "recordar") {
      if (texto.length > 200) return falla("La nota es muy larga (máximo 200 caracteres).");
      return { ok: true, propuesta: { tipo: "nota", texto: `${enc} Guardar nota: ${texto}`, datos: { operacion: "recordar", texto } } };
    }
    if (i?.operacion !== "olvidar") return falla("Operación no válida.");
    const { data } = leer(await sdb(ctx).from("asistente_notas").select("id, texto").eq("restaurant_id", ctx.tenant.restaurant.id));
    const n = normalizar(texto);
    const todas = (data ?? []) as { id: string; texto: string }[];
    const exactas = todas.filter((x) => normalizar(x.texto) === n);
    const filas = exactas.length ? exactas : todas.filter((x) => normalizar(x.texto).includes(n));
    if (filas.length === 0) return falla("No encontré esa nota.");
    if (filas.length > 1) return falla(`Hay ${filas.length} notas parecidas: ¿cuál?`, filas.map((x) => x.texto));
    return { ok: true, propuesta: { tipo: "nota", texto: `${enc} Borrar nota: ${filas[0].texto}`, datos: { operacion: "olvidar", id: filas[0].id } } };
  },
  async ejecutar(ctx, datos) {
    const d = obj(datos);
    const t = sdb(ctx).from("asistente_notas");
    const r = ctx.tenant.restaurant.id;
    if (d?.operacion === "recordar" && txt(d.texto) && (d.texto as string).length <= 200) return cambio(await t.insert({ restaurant_id: r, texto: d.texto }).select("id"));
    if (d?.operacion === "olvidar" && txt(d.id)) return cambio(await t.delete().eq("id", d.id).eq("restaurant_id", r).select("id"));
    return NOK;
  },
};

const conLectura = (a: Accion): Accion => ({
  ...a,
  proponer: (ctx, input) =>
    a.proponer(ctx, input).catch((e) => {
      if (e instanceof ErrorLectura) return falla("No pude revisar eso. Intenta de nuevo.");
      throw e;
    }),
});
export const ACCIONES: Record<Tipo, Accion> = {
  tarea_extra: conLectura(tareaExtra),
  aviso_area: conLectura(avisoArea),
  turno: conLectura(TURNO),
  semana: conLectura(SEMANA),
  faltante: conLectura(faltante),
  pedido: conLectura(PEDIDO),
  proveedor: conLectura(proveedor),
  vino: conLectura(vino),
  nota: conLectura(nota),
  corte: conLectura(CORTE),
  gasto: conLectura(GASTO),
  vino_recibido: conLectura(vinoRecibido),
  asistencia: conLectura(ASISTENCIA),
  pago: conLectura(PAGO),
};
