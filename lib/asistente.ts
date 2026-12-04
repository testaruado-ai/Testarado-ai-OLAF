import "server-only";
import { peso, lineasCaja, lineasEquipo, lineasTareas, lineasTurnos, lineasVenta } from "./asistente-reglas";
import type { PreguntaId, Respuesta } from "./asistente-temas";
import { getPanel } from "./panel";
import { diaLaboral } from "./reglas/asistencia";
import { armarResumen, porRevisar } from "./resumen";
import { mueve } from "./resumen-reglas";
import { createClient } from "./supabase/server";
import type { Tenant } from "./tenant";

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const diaMes = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });

/** Contesta una pregunta del chat con reglas y datos, sin IA. */
export async function responder(tenant: Tenant, id: Exclude<PreguntaId, "resumen_hoy" | "resumen_ayer" | "resumen_semana">): Promise<Respuesta> {
  const { restaurant } = tenant;
  const s = restaurant.slug;
  const supabase = await createClient();
  const hoy = diaLaboral(Date.now(), restaurant.settings.timezone);
  const link = (modulo: string, label: string) => ({ href: `/${s}/${modulo}`, label });
  const resumen = () => armarResumen(supabase, restaurant, hoy);

  switch (id) {
    case "revisar": {
      const lineas = porRevisar(await resumen());
      return { lineas, vacio: "Todo en orden.", link: link("actividad", "Actividad") };
    }
    case "venta": {
      const [r, p] = await Promise.all([resumen(), getPanel(tenant)]);
      return { lineas: lineasVenta(r.venta, p, r.abierto), link: link("inicio", "Inicio") };
    }
    case "equipo_hoy":
      return { lineas: lineasEquipo((await resumen()).llegadas), vacio: "Hoy nadie tiene turno.", link: link("finanzas?seccion=asistencia", "Asistencia") };
    case "equipo_manana": {
      const manana = mueve(hoy, 1);
      const base = { link: link("horarios", "Horarios") };
      if (restaurant.settings.closed_weekdays.includes(new Date(`${manana}T00:00:00Z`).getUTCDay() || 7)) return { ...base, lineas: [], vacio: "Mañana está cerrado." };
      const { data, error } = await supabase.from("shifts").select("starts_at, ends_at, staff(name)").eq("restaurant_id", restaurant.id).eq("day", manana).order("starts_at");
      if (error) throw new Error(`Asistente: ${error.message}`);
      const turnos = data.map((t) => ({ nombre: t.staff?.name ?? "Alguien", entra: t.starts_at.slice(0, 5), sale: t.ends_at?.slice(0, 5) ?? null }));
      return { ...base, lineas: lineasTurnos(turnos), vacio: "Mañana nadie tiene turno." };
    }
    case "compras": {
      const p = await getPanel(tenant);
      const lineas = [`${plural(p.faltantesPorAprobar, "faltante", "faltantes")} por aprobar.`];
      if (p.pedido) lineas.push(`Pedido de la semana: ${p.pedido.recibido} de ${p.pedido.total} recibidos.`);
      return { lineas, link: link("faltantes", "Faltantes") };
    }
    case "barra": {
      const p = await getPanel(tenant);
      const lineas = p.alertasBarra.slice(0, 5).map((a) => `${a.name}: ${a.stock === 1 ? "queda" : "quedan"} ${a.stock}, mínimo ${a.min}.`);
      if (p.alertasTotal > lineas.length) lineas.push(`y ${p.alertasTotal - lineas.length} más.`);
      return { lineas, vacio: "Nada bajo el mínimo.", link: link("barra", "Barra") };
    }
    case "vinos": {
      // Mismo corte de 90 días que armarResumen.
      const [ordenes, pendientes] = await Promise.all([
        supabase.from("wine_orders").select("id, ordered_on").eq("restaurant_id", restaurant.id).gte("ordered_on", mueve(hoy, -90)).order("ordered_on", { ascending: false }),
        supabase.from("wine_order_lines").select("wine_order_id, qty, wines(name)").eq("restaurant_id", restaurant.id).is("received_at", null),
      ]);
      if (ordenes.error || pendientes.error) throw new Error("Asistente: vinos");
      const lineas = ordenes.data.flatMap((o) => {
        const faltan = pendientes.data.filter((l) => l.wine_order_id === o.id).map((l) => `${l.wines?.name ?? "Vino eliminado"} (${l.qty})`);
        return faltan.length ? [`Pedido del ${diaMes.format(new Date(`${o.ordered_on}T00:00:00Z`)).replace(".", "")}: ${faltan.length === 1 ? "falta" : "faltan"} ${faltan.join(", ")}.`] : [];
      });
      return { lineas, vacio: "Todo lo pedido ya llegó.", link: link("vinos", "Vinos") };
    }
    case "caja": {
      const r = await resumen();
      return { lineas: r.abierto ? lineasCaja(r.corte, r.gastos) : [], vacio: "Hoy está cerrado.", link: link("caja", "Caja") };
    }
    case "pagos": {
      const p = await getPanel(tenant);
      const lineas = [];
      if (p.nomina) lineas.push(`Nómina hasta hoy: ${peso(p.nomina)}${p.nominaPctVenta !== null ? ` (${Math.round(p.nominaPctVenta)}% de la venta)` : ""}.`);
      if (p.propinas) lineas.push(`Propinas a repartir: ${peso(p.propinas)}.`);
      return { lineas, vacio: "Todavía no hay datos de la semana.", link: link("finanzas", "Finanzas") };
    }
    case "tareas": {
      const r = await resumen();
      return { lineas: r.abierto ? lineasTareas(r.tareas) : [], vacio: r.abierto ? "Hoy no hay tareas." : "Hoy está cerrado.", link: link("tareas", "Tareas") };
    }
  }
}
