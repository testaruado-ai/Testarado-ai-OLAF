import type { Database, Json } from "@/lib/supabase/types";
import { diaLaboral } from "@/lib/reglas/asistencia";
import type { Ctx, Propuesta } from "./tipos";

export type Fila = Database["public"]["Tables"]["asistente_mensajes"]["Row"];

const HORAS_36 = 36 * 3600_000;

/** Filas del día laboral de hoy (zona del restaurante), en orden. */
export async function cargarHoy(ctx: Ctx): Promise<Fila[]> {
  const tz = ctx.tenant.restaurant.settings.timezone;
  const { data, error } = await ctx.db
    .from("asistente_mensajes")
    .select("*")
    .eq("restaurant_id", ctx.tenant.restaurant.id)
    .gte("at", new Date(Date.now() - HORAS_36).toISOString())
    .order("at", { ascending: true });
  if (error) throw error; // el tope de llamadas sale de aquí: si no se puede leer, no se contesta
  return (data ?? []).filter((f) => diaLaboral(Date.parse(f.at), tz) === ctx.hoy).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export async function guardar(
  ctx: Ctx,
  f: { de: Fila["de"]; texto: string; accion?: Propuesta; estado?: Fila["estado"]; tokens?: { in: number; out: number; cache: number } },
): Promise<string> {
  const { data, error } = await ctx.db
    .from("asistente_mensajes")
    .insert({
      restaurant_id: ctx.tenant.restaurant.id,
      de: f.de,
      texto: f.texto,
      accion: (f.accion ?? null) as unknown as Json,
      estado: f.estado ?? null,
      tokens_in: f.tokens?.in ?? null,
      tokens_out: f.tokens?.out ?? null,
      tokens_cache: f.tokens?.cache ?? null,
    })
    .select("id")
    .single();
  if (error || !data) throw error ?? new Error("sin id");
  return data.id;
}

export async function llamadasHoy(ctx: Ctx): Promise<number> {
  return (await cargarHoy(ctx)).filter((f) => f.tokens_in !== null).length;
}

export async function cargarNotas(ctx: Ctx): Promise<string[]> {
  const { data, error } = await ctx.db
    .from("asistente_notas")
    .select("texto")
    .eq("restaurant_id", ctx.tenant.restaurant.id)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((n) => n.texto);
}

/** Deja una pregunta rápida (botón o resumen) en el historial; nunca lanza. El saludo del día lo pone el chat (saludoDeTaru), no va aquí. */
export async function guardarRapida(armarCtx: () => Ctx | Promise<Ctx>, etiqueta: string, lineas: string[]): Promise<void> {
  try {
    const ctx = await armarCtx();
    await guardar(ctx, { de: "andres", texto: etiqueta });
    await guardar(ctx, { de: "asistente", texto: lineas.join("\n") });
  } catch {
    console.error("asistente", "historial");
  }
}
