import type { SupabaseClient } from "@supabase/supabase-js";
import { hhmm } from "@/components/tareas/tareas";
import { buscar } from "./nombres";
import type { Ctx, Resultado } from "./tipos";

export const encabezado = (nombre: string | null): string => (nombre ? `${nombre}, ¿está bien?` : "¿Está bien?");

export const NOK = { ok: false } as const;
export const falla = (mensaje: string, opciones?: string[]): Resultado => ({ ok: false, mensaje, ...(opciones && { opciones }) });
export const sdb = (ctx: Ctx) => ctx.db as unknown as SupabaseClient; // tablas elegidas en tiempo de ejecución
export const dueno = (ctx: Ctx) => ctx.tenant.membership.display_name;
export const obj = (d: unknown): Record<string, unknown> | null => (d && typeof d === "object" && !Array.isArray(d) ? (d as Record<string, unknown>) : null);
export const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
export const opt = (v: unknown): string | null | undefined => (v == null ? null : (txt(v) ?? undefined)); // undefined = inválido
/** "YYYY-MM-DD" de un día que existe: "2026-11-31" no (Date lo pasaría al 1 de diciembre). */
export const esDia = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(v);
};
export const cambio = (r: { data: unknown[] | null; error: unknown }) => ({ ok: !r.error && (r.data?.length ?? 0) > 0 });

export const nulo = (type: string, extra: Record<string, unknown> = {}) => ({ type: [type, "null"], ...extra });
export const nuloEnum = (values: string[], extra: Record<string, unknown> = {}) => ({ anyOf: [{ type: "string", enum: values }, { type: "null" }], ...extra });
export const schema = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });

/** "vie 27 nov" */
export const diaCorto = (iso: string) =>
  new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(`${iso}T00:00:00Z`))
    .replace(/[.,]/g, "").replace(" de ", " ");

/** "12:50 del mediodía": la hora como la dice Andrés, en la zona del restaurante. */
export function hora(iso: string, tz: string): string {
  const [h, m] = hhmm(iso, tz).split(":");
  const n = Number(h);
  const parte = n < 6 ? "de la madrugada" : n < 12 ? "de la mañana" : n < 13 ? "del mediodía" : n < 20 ? "de la tarde" : "de la noche";
  return `${n % 12 || 12}:${m} ${parte}`;
}

const FECHA_HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)$/;

/** Cambia cada fecha con hora de la base (UTC) por "vie 27 nov, 12:50 del mediodía"; días ("2026-11-27") y horas solas no se tocan. */
export const aLocal = (v: unknown, tz: string): unknown =>
  typeof v === "string" && FECHA_HORA.test(v)
    ? `${diaCorto(new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(v)))}, ${hora(v, tz)}`
    : Array.isArray(v)
      ? v.map((x) => aLocal(x, tz))
      : v && typeof v === "object"
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aLocal(x, tz)]))
        : v;

/** Resuelve un nombre a un solo id, o regresa el fallo (sin coincidencias / ambiguo). */
export async function uno(ctx: Ctx, tipo: Parameters<typeof buscar>[1], nombre: string, vacio: string): Promise<{ id: string; nombre: string } | Resultado> {
  const r = await buscar(ctx, tipo, nombre);
  if (r.length === 0) return falla(vacio);
  if (r.length > 1) return falla(`Hay ${r.length} con ese nombre: ¿cuál?`, r.map((x) => x.nombre));
  return r[0];
}
export const esFallo = (x: { id: string } | Resultado): x is Resultado => "ok" in x;
