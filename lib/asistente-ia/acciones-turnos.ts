import { isoWeekday } from "@/components/finanzas/types";
import { defaultEnd, fmtTime, type Shift } from "@/components/horarios/horario";
import { avisoText, suggestWeeks } from "@/components/horarios/sugerir";
import { addToOrder, ensureOrder } from "@/components/pedido/orden";
import { num } from "@/lib/format";
import { HIST_WEEKS, learn, MIN_WEEKS, suggest, type HistRow } from "@/lib/reglas/pedido";
import { parseWeek, shiftWeek, weekStart } from "@/lib/reglas/semana";
import { cambio, diaCorto, dueno, encabezado, esDia, esFallo, falla, NOK, nulo, nuloEnum, obj, schema, sdb, txt, uno } from "./ayudas";
import { leer } from "./nombres";
import type { Accion, Ctx } from "./tipos";

const CONFLICTO = "restaurant_id,staff_id,day";
const hora = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const cerrado = (ctx: Ctx, dia: string) => ctx.tenant.restaurant.settings.closed_weekdays.includes(isoWeekday(dia));
const plural = (n: number, uno1: string, varios: string) => `${n} ${n === 1 ? uno1 : varios}`;
const fin = (h: string | null) => h ?? "Cierre";

/** "vie 27 nov" → "27 nov" */
const diaMes = (iso: string) => diaCorto(iso).split(" ").slice(1).join(" ");

const FILA_TURNO = (r: unknown): r is Shift => {
  const o = obj(r);
  return !!o && !!txt(o.staff_id) && esDia(o.day) && hora(o.starts_at) && (o.ends_at === null || hora(o.ends_at));
};

export const TURNO: Accion = {
  tipo: "turno",
  descripcion: "Poner o quitar el turno de una persona activa en un día (no en día cerrado).",
  schema: schema({
    operacion: { type: "string", enum: ["poner", "quitar"] },
    persona: { type: "string" },
    dia: { type: "string", description: "YYYY-MM-DD" },
    entra: nulo("string", { description: "HH:MM; obligatorio al poner" }),
    sale: nulo("string", { description: "HH:MM; null = al cierre" }),
  }),
  async proponer(ctx, input) {
    const i = obj(input);
    if (!i || (i.operacion !== "poner" && i.operacion !== "quitar") || !txt(i.persona) || !esDia(i.dia)) return falla("Faltan datos: operación, persona y día.");
    if (cerrado(ctx, i.dia)) return falla("Ese día está cerrado.");
    const poner = i.operacion === "poner";
    if (poner && !hora(i.entra)) return falla("Dime a qué hora entra (HH:MM).");
    if (poner && i.sale != null && !hora(i.sale)) return falla("La hora de salida no es válida (HH:MM).");
    const p = await uno(ctx, "persona", String(i.persona), "No encontré a nadie activo con ese nombre.");
    if (esFallo(p)) return p;
    const enc = encabezado(dueno(ctx));
    if (!poner) return { ok: true, propuesta: { tipo: "turno", texto: `${enc} Quitar el turno de ${p.nombre} el ${diaCorto(i.dia)}`, datos: { staff_id: p.id, day: i.dia } } };
    const entra = i.entra as string;
    const sale = i.sale === undefined ? defaultEnd(entra) : (i.sale as string | null); // omitida: entrada + 8 h; null: al cierre
    return {
      ok: true,
      propuesta: {
        tipo: "turno",
        texto: `${enc} Poner a ${p.nombre} el ${diaCorto(i.dia)} de ${entra} ${sale ? `a ${sale}` : "al cierre"}`,
        datos: { staff_id: p.id, day: i.dia, starts_at: entra, ends_at: sale },
      },
    };
  },
  async ejecutar(ctx, datos) {
    const d = obj(datos);
    if (!d || !txt(d.staff_id) || !esDia(d.day)) return NOK;
    const t = sdb(ctx).from("shifts");
    const r = ctx.tenant.restaurant.id;
    if ("starts_at" in d) {
      if (!FILA_TURNO(d)) return NOK;
      return cambio(await t.upsert({ restaurant_id: r, staff_id: d.staff_id, day: d.day, starts_at: d.starts_at, ends_at: d.ends_at }, { onConflict: CONFLICTO }).select("staff_id"));
    }
    return cambio(await t.delete().eq("restaurant_id", r).eq("staff_id", d.staff_id).eq("day", d.day).select("staff_id"));
  },
};

export const SEMANA: Accion = {
  tipo: "semana",
  descripcion: "Sugerir y guardar el horario de la semana que sigue con el historial (solo llena huecos). Como el botón Sugerir 1 semana.",
  schema: schema({}),
  async proponer(ctx) {
    const { id, settings } = ctx.tenant.restaurant;
    const start = shiftWeek(weekStart(new Date(), settings.timezone), 1);
    const { data: people } = leer(await ctx.db.rpc("staff_roster", { rid: id }));
    const { data } = leer(
      await ctx.db.from("shifts").select("staff_id, day, starts_at, ends_at").eq("restaurant_id", id).order("day").gte("day", shiftWeek(start, -8)).lt("day", shiftWeek(start, 1)),
    );
    // shortcut: sin paginar; con 1000 turnos en 9 semanas, paginar (igual que el diálogo).
    if ((data?.length ?? 0) >= 1000) return falla("Hay demasiados turnos para calcular la sugerencia.");
    const saved: Shift[] = (data ?? []).map((s) => ({ ...s, starts_at: fmtTime(s.starts_at), ends_at: s.ends_at && fmtTime(s.ends_at) }));
    const res = suggestWeeks({ people: people ?? [], saved, start, weeks: 1, closed: (d) => cerrado(ctx, d) });
    if (!res.rows.length) return falla("No hay historial suficiente para sugerir la semana.");
    const nombre = new Map((people ?? []).map((p) => [p.id, p.name]));
    const porDia = new Map<string, string[]>();
    for (const r of res.rows) porDia.set(r.day, [...(porDia.get(r.day) ?? []), `${nombre.get(r.staff_id) ?? "?"} ${r.starts_at}–${fin(r.ends_at)}`]);
    // Los avisos (días con menos gente que de costumbre) van primero, como en el diálogo de Horarios.
    const detalle = [
      ...res.avisos.map(avisoText),
      ...[...porDia].map(([dia, l]) => {
        const [sem, n] = diaCorto(dia).split(" ");
        return `${sem[0].toUpperCase()}${sem.slice(1)} ${n}: ${l.join(", ")}`;
      }),
    ];
    const avisos = res.avisos.length ? `, ${plural(res.avisos.length, "aviso", "avisos")}` : "";
    return {
      ok: true,
      propuesta: {
        tipo: "semana",
        texto: `${encabezado(dueno(ctx))} Guardar ${plural(res.rows.length, "turno", "turnos")} del ${diaMes(res.days[0])} al ${diaMes(res.days[res.days.length - 1])}${avisos}`,
        datos: { rows: res.rows },
        detalle,
      },
    };
  },
  async ejecutar(ctx, datos) {
    const rows = obj(datos)?.rows;
    if (!Array.isArray(rows) || rows.length === 0 || !rows.every(FILA_TURNO)) return NOK;
    const filas = rows.map((r) => ({ restaurant_id: ctx.tenant.restaurant.id, staff_id: r.staff_id, day: r.day, starts_at: r.starts_at, ends_at: r.ends_at }));
    // ignoreDuplicates: lo que alguien llenó mientras tanto no se pisa
    return cambio(await sdb(ctx).from("shifts").upsert(filas, { onConflict: CONFLICTO, ignoreDuplicates: true }).select("staff_id"));
  },
};

type Prod = { id: string; name: string; unit: string };
type Linea = { product_id: string; qty: number; unit: string };

/** Lo que ya está en el pedido de la semana: producto → cantidad. */
async function enPedido(ctx: Ctx, semana: string): Promise<Map<string, number>> {
  const rid = ctx.tenant.restaurant.id;
  const { data: orden } = leer(await ctx.db.from("orders").select("id").eq("restaurant_id", rid).eq("week_start", semana));
  if (!orden?.[0]) return new Map();
  const { data } = leer(await ctx.db.from("order_items").select("product_id, qty").eq("order_id", orden[0].id));
  return new Map((data ?? []).map((r) => [r.product_id, Number(r.qty)]));
}

const productos = async (ctx: Ctx, ids?: string[]): Promise<Map<string, Prod>> => {
  let q = sdb(ctx).from("products").select("id, name, unit").eq("restaurant_id", ctx.tenant.restaurant.id);
  q = ids ? q.in("id", ids) : q.eq("active", true);
  return new Map(((leer(await q).data ?? []) as Prod[]).map((p) => [p.id, p]));
};

export const PEDIDO: Accion = {
  tipo: "pedido",
  descripcion: "Agregar productos al pedido de la semana: los que digas (modo productos) o lo que se suele pedir en un área (modo lo_de_siempre).",
  schema: schema({
    modo: { type: "string", enum: ["productos", "lo_de_siempre"] },
    productos: nulo("array", {
      items: { type: "object", properties: { nombre: { type: "string" }, cantidad: { type: "number" } }, required: ["nombre", "cantidad"], additionalProperties: false },
    }),
    area: nuloEnum(["cocina", "limpieza"]),
  }),
  async proponer(ctx, input) {
    const i = obj(input);
    const rid = ctx.tenant.restaurant.id;
    // Domingo = pedido de la semana que empieza (igual que la pantalla de Pedido).
    const semana = weekStart(new Date(Date.now() + 86_400_000), ctx.tenant.restaurant.settings.timezone);
    const ya = await enPedido(ctx, semana);
    let lineas: Linea[] = [];
    let nombres: Map<string, Prod>;

    if (i?.modo === "productos") {
      const lista = Array.isArray(i.productos) ? i.productos : [];
      if (lista.length === 0) return falla("Dime qué productos agregar.");
      const pedidos: { id: string; qty: number }[] = [];
      for (const x of lista) {
        const o = obj(x);
        if (!o || !txt(o.nombre) || typeof o.cantidad !== "number" || !(o.cantidad > 0) || !Number.isFinite(o.cantidad)) return falla("Dime el nombre y la cantidad de cada producto.");
        const p = await uno(ctx, "producto", String(o.nombre), "No está en el catálogo; dalo de alta en Pedido.");
        if (esFallo(p)) return p;
        // El mismo producto dos veces es una sola línea: addToOrder guardaría solo una.
        const mismo = pedidos.find((x) => x.id === p.id);
        if (mismo) mismo.qty += o.cantidad;
        else pedidos.push({ id: p.id, qty: o.cantidad });
      }
      nombres = await productos(ctx, pedidos.map((p) => p.id));
      for (const p of pedidos) {
        const prod = nombres.get(p.id);
        if (!prod) return falla("No está en el catálogo; dalo de alta en Pedido.");
        if (ya.has(p.id)) return falla(`Ya está en el pedido (${num(ya.get(p.id)!)} ${prod.unit}).`);
        lineas.push({ product_id: p.id, qty: p.qty, unit: prod.unit });
      }
    } else if (i?.modo === "lo_de_siempre") {
      const area = i.area === "cocina" || i.area === "limpieza" ? i.area : null;
      if (!area) return falla("Dime si es de cocina o de limpieza.");
      // Una consulta por semana: una sola pasaría el tope de 1000 filas de Supabase y perdería filas sin avisar.
      const semanas = Array.from({ length: HIST_WEEKS }, (_, n) => shiftWeek(semana, -(n + 1)));
      const resp = await Promise.all(
        semanas.map((w) =>
          ctx.db.from("order_items").select("product_id, qty, unit, from_week, orders!inner(week_start), products!inner(area, unit)").eq("restaurant_id", rid).eq("orders.week_start", w),
        ),
      );
      const historial: HistRow[] = resp.flatMap((r) => leer(r).data ?? []).map((r) => ({
        week: r.orders.week_start,
        product_id: r.product_id,
        area: r.products.area as HistRow["area"],
        qty: Number(r.qty),
        unit: r.unit ?? r.products.unit,
        from_week: r.from_week,
      }));
      const aprendido = learn(historial);
      const llevan = aprendido.weeksByArea[area];
      if (llevan < MIN_WEEKS) return falla(`Todavía no hay historial suficiente para sugerir ${area} (lleva ${llevan} de ${MIN_WEEKS} semanas).`);
      nombres = await productos(ctx);
      lineas = suggest(area, aprendido.weeksByArea, aprendido.stats, new Set(ya.keys()))
        .filter((r) => nombres.has(r.product_id))
        .map((r) => ({ product_id: r.product_id, qty: r.qty, unit: r.unit }));
      if (!lineas.length) return falla("No hay nada que sugerir esta semana.");
    } else {
      return falla("Dime qué productos o si quieres lo de siempre.");
    }

    return {
      ok: true,
      propuesta: {
        tipo: "pedido",
        texto: `${encabezado(dueno(ctx))} Agregar ${plural(lineas.length, "producto", "productos")} al pedido de la semana`,
        datos: { semana, items: lineas },
        detalle: lineas.map((l) => `${nombres.get(l.product_id)?.name} — ${num(l.qty)} ${l.unit}`),
      },
    };
  },
  async ejecutar(ctx, datos) {
    const d = obj(datos);
    const items = d?.items;
    const valida = (x: unknown): x is Linea => {
      const o = obj(x);
      return !!o && !!txt(o.product_id) && typeof o.qty === "number" && o.qty > 0 && Number.isFinite(o.qty) && !!txt(o.unit);
    };
    if (!d || !parseWeek(txt(d.semana) ?? "", "") || !Array.isArray(items) || items.length === 0 || !items.every(valida)) return NOK;
    const rid = ctx.tenant.restaurant.id;
    const orden = await ensureOrder(ctx.db, rid, d.semana as string);
    if (!orden) return NOK;
    const nuevos = await addToOrder(ctx.db, rid, orden, items.map((l) => ({ product_id: l.product_id, qty: l.qty, unit: l.unit, status: "pendiente" as const, from_week: null })));
    return { ok: !!nuevos?.length };
  },
};
