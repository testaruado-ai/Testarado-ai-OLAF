import { diaLaboral } from "@/lib/reglas/asistencia";
import { ACCIONES } from "./acciones";
import { dueno } from "./ayudas";
import { guardar } from "./historial";
import type { Ctx, Propuesta } from "./tipos";

type Estado = "hecha" | "fallo" | "rechazada" | "pendiente";
type Salida = { estado: Estado; mensaje: string };

const MENSAJE: Record<Estado, string> = {
  hecha: "Hecho.",
  fallo: "No se pudo. Ábrelo en la pantalla.",
  rechazada: "Cancelado.",
  pendiente: "Sigue pendiente.",
};
const VENCIDA: Salida = { estado: "fallo", mensaje: "Esa propuesta ya no vale. Pídemela de nuevo." };
const salida = (estado: Estado): Salida => ({ estado, mensaje: MENSAJE[estado] });

/** El dueño dijo Sí o No a una propuesta. Solo el id llega del navegador; la acción sale de la fila. */
export async function confirmar(ctx: Ctx, id: string, si: boolean): Promise<Salida> {
  const tz = ctx.tenant.restaurant.settings.timezone;
  const tabla = () => ctx.db.from("asistente_mensajes");
  const { data: fila } = await tabla().select("*").eq("id", id).eq("restaurant_id", ctx.tenant.restaurant.id).maybeSingle();
  if (!fila || fila.de !== "accion" || fila.user_id !== ctx.tenant.userId || diaLaboral(Date.parse(fila.at), tz) !== ctx.hoy) return VENCIDA;
  const prop = fila.accion as Propuesta | null;
  if (!prop) return VENCIDA;
  if (fila.estado !== "pendiente") return salida((fila.estado as Estado | null) ?? "fallo");

  const nombre = dueno(ctx) ?? "Se";
  // El mensaje del resultado es solo para el historial: si no se guarda, el estado real sigue siendo la respuesta.
  const dijo = (verbo: string, resto: string) =>
    guardar(ctx, { de: "accion", texto: `${nombre} ${verbo}: ${resto}` }).catch(() => console.error("asistente", "historial"));
  // Update condicionado a 'pendiente': solo uno gana. Quien pierde regresa el estado que dejó el ganador.
  const apartar = async (estado: Estado) => {
    if ((await tabla().update({ estado }).eq("id", id).eq("estado", "pendiente").select("id")).data?.length === 1) return null;
    const { data } = await tabla().select("estado").eq("id", id).maybeSingle();
    return salida((data?.estado as Estado | undefined) ?? "fallo");
  };

  // Apartar la fila antes de ejecutar: dos toques seguidos no pueden ejecutar dos veces.
  const perdio = await apartar(si ? "hecha" : "rechazada");
  if (perdio) return perdio;
  if (!si) {
    await dijo("canceló", prop.texto);
    return salida("rechazada");
  }
  let r: { ok: boolean; mensaje?: string } | undefined;
  try {
    r = await ACCIONES[prop.tipo]?.ejecutar(ctx, prop.datos);
  } catch {
    console.error("asistente", "ejecutar");
  }
  if (r?.ok === true) {
    await dijo("confirmó", `${prop.texto}. Hecho.`);
    return salida("hecha");
  }
  const { error } = await tabla().update({ estado: "fallo" }).eq("id", id);
  if (error) console.error("asistente", "historial");
  // El mensaje de la acción (p. ej. "El corte cambió…") queda en el historial: el modelo lo ve como aviso del sistema.
  await dijo("confirmó", `${prop.texto}. ${r?.mensaje ?? "No se pudo."}`);
  return r?.mensaje ? { estado: "fallo", mensaje: r.mensaje } : salida("fallo");
}
