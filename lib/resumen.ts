import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DELICADOS, frase, hora, limitesDia } from "./actividad";
import { asistenciaCfg, cierreDel, diaLaboral, minLaborales } from "./reglas/asistencia";
import type { Settings } from "./tenant";
import type { Database } from "./supabase/types";
import { faltaEntrada, mueve, pedidoAtrasado, tareasDeArea, type Resumen } from "./resumen-reglas";

export { porRevisar, sinDatos, type Resumen } from "./resumen-reglas";

const suma = (x: { cash: number; debit: number; credit: number }) => Number(x.cash) + Number(x.debit) + Number(x.credit);

const AREAS_TAREAS = ["sala", "cocina", "barra", "loza"];

export async function armarResumen(
  supabase: SupabaseClient<Database>,
  restaurant: { id: string; settings: Record<string, unknown> },
  dia: string,
): Promise<Resumen> {
  const settings = restaurant.settings as unknown as Settings;
  const tz = settings.timezone;
  const rid = restaurant.id;
  const cfg = asistenciaCfg(settings);
  const [desde, hasta] = limitesDia(dia, tz);
  const ahora = new Date();
  const hoy = diaLaboral(ahora.getTime(), tz);
  const isodow = new Date(`${dia}T00:00:00Z`).getUTCDay() || 7;
  const abierto = !(settings.closed_weekdays ?? []).includes(isodow);
  const ahoraLocal = hora(ahora.toISOString(), tz);
  const despuesDelCierre = dia < hoy || (dia === hoy && minLaborales(ahoraLocal) >= minLaborales(cierreDel(cfg, dia)));

  const [ventas, cortes, gastos, turnos, personal, marcas, tareasRes, faltantes, prods, conteos, recibidas, pedidos, pendientes, nuevos, descuentos, actividad, nombresRpc] = await Promise.all([
    supabase.from("sales_days").select("day, cash, debit, credit").eq("restaurant_id", rid).in("day", [dia, mueve(dia, -7)]),
    supabase.from("cortes").select("cash, debit, credit, estado, subido_por, subido_at").eq("restaurant_id", rid).eq("day", dia).order("subido_at", { ascending: false }).limit(1),
    supabase.from("gastos").select("monto").eq("restaurant_id", rid).eq("day", dia),
    supabase.from("shifts").select("staff_id, starts_at").eq("restaurant_id", rid).eq("day", dia),
    supabase.from("staff").select("id, name").eq("restaurant_id", rid),
    supabase.from("attendance_marks").select("staff_id, kind, at").eq("restaurant_id", rid).eq("day", dia),
    // task_checks/task_templates no se leen directo (sin grant): el RPC por área lo hace.
    Promise.all(AREAS_TAREAS.map((p_area) => supabase.rpc("tareas_del_dia", { p_restaurant: rid, p_area, p_day: dia }))),
    supabase.from("shortages").select("status, created_at, approved_at, updated_at").eq("restaurant_id", rid)
      .or(`status.eq.capturado,and(created_at.gte.${desde},created_at.lt.${hasta}),and(approved_at.gte.${desde},approved_at.lt.${hasta}),and(updated_at.gte.${desde},updated_at.lt.${hasta})`),
    supabase.from("products").select("id").eq("restaurant_id", rid).eq("area", "barra"),
    supabase.from("inventory_counts").select("product_id").eq("restaurant_id", rid).eq("counted_on", dia),
    supabase.from("wine_order_lines").select("qty").eq("restaurant_id", rid).gte("received_at", desde).lt("received_at", hasta),
    // shortcut: solo pedidos de los últimos 90 días; subir si hay pedidos de vino que tardan más en llegar.
    supabase.from("wine_orders").select("id, ordered_on").eq("restaurant_id", rid).lte("ordered_on", dia).gte("ordered_on", mueve(dia, -90)),
    supabase.from("wine_order_lines").select("wine_order_id").eq("restaurant_id", rid).is("received_at", null),
    supabase.from("wines").select("id", { count: "exact", head: true }).eq("restaurant_id", rid).gte("created_at", desde).lt("created_at", hasta),
    supabase.from("tip_deductions").select("note, amount").eq("restaurant_id", rid).gte("created_at", desde).lt("created_at", hasta).order("created_at"),
    supabase.from("actividad").select("at, actor, area, tipo, objeto, detalle").eq("restaurant_id", rid).in("tipo", [...DELICADOS]).gte("at", desde).lt("at", hasta).order("at", { ascending: false }),
    supabase.rpc("nombres_equipo", { rid }),
  ]);

  const fallo = [ventas, cortes, gastos, turnos, personal, marcas, ...tareasRes, faltantes, prods, conteos, recibidas, pedidos, pendientes, nuevos, descuentos, actividad, nombresRpc].find((q) => q.error);
  if (fallo?.error) throw new Error(`Resumen: ${fallo.error.message}`);

  const nombres = Object.fromEntries((nombresRpc.data ?? []).map((m) => [m.user_id, m.nombre]));
  const quien = (id: string | null) => (id ? (nombres[id] ?? "Alguien") : "Sistema");

  const v = (ventas.data ?? []).find((x) => x.day === dia);
  const vp = (ventas.data ?? []).find((x) => x.day === mueve(dia, -7));
  const c = cortes.data?.[0];
  const gs = gastos.data ?? [];

  const staff = new Map((personal.data ?? []).map((s) => [s.id, s.name]));
  const vistos = new Set<string>();
  const llegadas = (turnos.data ?? [])
    .filter((t) => !vistos.has(t.staff_id) && vistos.add(t.staff_id))
    .map((t) => {
      const mias = (marcas.data ?? []).filter((m) => m.staff_id === t.staff_id).sort((a, b) => a.at.localeCompare(b.at));
      const e = mias.find((m) => m.kind === "entrada");
      const s = mias.findLast((m) => m.kind === "salida");
      const entrada = e ? hora(e.at, tz) : null;
      return {
        nombre: staff.get(t.staff_id) ?? "Alguien",
        entrada,
        sinEntrada: !entrada && faltaEntrada(dia, hoy, ahoraLocal, t.starts_at, cfg.tolerancia_min),
        tarde: !!entrada && minLaborales(entrada) > minLaborales(t.starts_at) + cfg.tolerancia_min,
        salida: s ? hora(s.at, tz) : null,
      };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre));

  const tareas = AREAS_TAREAS.flatMap((area, i) => tareasDeArea(area, tareasRes[i].data) ?? []);

  const en = (x: string | null) => !!x && x >= desde && x < hasta;
  const fl = faltantes.data ?? [];
  const barraIds = new Set((prods.data ?? []).map((p) => p.id));
  const ordenes = new Set((pedidos.data ?? []).filter((o) => pedidoAtrasado(o.ordered_on, dia)).map((o) => o.id));
  const conFaltantes = new Set((pendientes.data ?? []).map((l) => l.wine_order_id).filter((id) => ordenes.has(id)));
  const act = actividad.data ?? [];

  return {
    dia,
    abierto,
    despuesDelCierre,
    venta: v ? { total: suma(v), pasada: vp ? suma(vp) : null } : null,
    corte: c ? { estado: c.estado as NonNullable<Resumen["corte"]>["estado"], por: c.subido_por ? quien(c.subido_por) : null, hora: hora(c.subido_at, tz), total: suma(c) } : null,
    gastos: { n: gs.length, total: gs.reduce((s, g) => s + Number(g.monto), 0) },
    llegadas,
    tareas,
    faltantes: {
      reportados: fl.filter((f) => en(f.created_at)).length,
      aprobados: fl.filter((f) => en(f.approved_at)).length,
      resueltos: fl.filter((f) => f.status === "resuelto" && en(f.updated_at)).length,
      porAprobar: fl.filter((f) => f.status === "capturado").length,
    },
    barra: { contados: new Set((conteos.data ?? []).map((k) => k.product_id).filter((id) => barraIds.has(id))).size },
    vinos: {
      recibidas: (recibidas.data ?? []).reduce((s, l) => s + Number(l.qty), 0),
      nuevos: nuevos.count ?? 0,
      quitados: act.filter((a) => a.tipo === "vino_quitado").length,
      pedidosConFaltantes: conFaltantes.size,
    },
    cambios: act.map((a) => ({ hora: hora(a.at, tz), quien: quien(a.actor), frase: frase({ tipo: a.tipo, n: 1, objeto: a.objeto, detalle: a.detalle, area: a.area }) })),
    descuentos: (descuentos.data ?? []).map((d) => ({ nota: d.note, monto: Number(d.amount) })),
  };
}
