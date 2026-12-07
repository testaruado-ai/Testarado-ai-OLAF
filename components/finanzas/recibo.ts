import type { SupabaseClient } from "@supabase/supabase-js";
import { money } from "@/lib/format";
import { round2 } from "@/lib/reglas/dinero";
import { weekAttendance } from "@/lib/reglas/nomina";
import { weekDays } from "@/lib/reglas/semana";
import type { Settings } from "@/lib/tenant";
import { nombreCompleto } from "@/lib/usuarios";
import type { PayRow } from "./cierre";
import { pointKey, type Points } from "./types";

export type TipoRecibo = "nomina" | "propina";

export type ReciboData = {
  id: string;
  tipo: TipoRecibo;
  nombre: string;
  area: string | null;
  week: string;
  monto: number; // lo que cobra con este recibo: la nómina o la propina
  pagoFijo: boolean;
  asistencia: { day: string; points: number }[] | null;
  turnos: string[] | null; // dias que le tocaba venir; con asistencia arman "Tu semana"
  // ruta: PNG de la firma dibujada en el bucket privado "firmas" (los recibos viejos no tienen); url: liga para verla.
  firma: { nombre: string; fecha: string; ruta?: string | null; url?: string } | null;
};

/** Cada persona tiene dos recibos por semana; el id solo no basta para distinguirlos. */
export const claveRecibo = (r: Pick<ReciboData, "id" | "tipo">) => `${r.id}:${r.tipo}`;
/** Los recibos del servidor, con la firma hecha en este aparato mientras la página no la trae: la del servidor manda. */
export const conFirmasLocales = (recibos: ReciboData[], locales: Record<string, NonNullable<ReciboData["firma"]>>): ReciboData[] =>
  recibos.map((r) => (r.firma || !locales[claveRecibo(r)] ? r : { ...r, firma: locales[claveRecibo(r)] }));
export const TITULO: Record<TipoRecibo, string> = { nomina: "RECIBO DE NÓMINA", propina: "RECIBO DE PROPINA" };
export const CONCEPTO: Record<TipoRecibo, string> = { nomina: "Sueldo de la semana", propina: "Propina de la semana" };

/** Lo congelado del pago manda; si aun no hay (o no se guardo), lo actual. */
export function fromPayRow(r: PayRow, ctx: { week: string; days: string[]; points: Points; expected: (id: string, day: string) => boolean; ajuste?: Record<string, number>; rest?: number; enCurso?: boolean; fijo?: Record<string, number> }, tipo: TipoRecibo): ReciboData {
  const p = r.paid;
  const [at, name, ruta] = tipo === "propina" ? [p?.propina_signed_at, p?.propina_signed_name, p?.propina_signed_firma] : [p?.signed_at, p?.signed_name, p?.signed_firma];
  // Si la asistencia cambio despues de pagar, la de hoy no cuadraria con lo pagado.
  // Con la semana en curso las asistencias son lo que va, y un número fijo lo puso el dueño: la semana no se explicaría.
  const sinSemana = r.now || ctx.enCurso || ctx.fijo?.[r.person.id] !== undefined;
  return {
    id: r.person.id,
    tipo,
    nombre: nombreCompleto(r.person),
    area: r.person.area,
    week: ctx.week,
    monto: tipo === "propina" ? r.propina : r.nomina,
    pagoFijo: p?.pago_fijo ?? r.person.fixed_weekly !== null,
    asistencia: sinSemana ? null : ctx.days.map((day) => ({ day, points: ctx.points[pointKey(r.person.id, day)] ?? 0 })).filter((a) => a.points > 0),
    turnos: sinSemana ? null : ctx.days.filter((day) => ctx.expected(r.person.id, day)),
    firma: name && at ? { nombre: name, fecha: at, ruta: ruta ?? null } : null,
  };
}

type MisRecibosRow = {
  id: string; week: string; dias: number | string; nomina: number | string; propina: number | string | null; pago_fijo: boolean;
  signed_at: string | null; signed_name: string | null; signed_firma?: string | null;
  propina_signed_at?: string | null; propina_signed_name?: string | null; propina_signed_firma?: string | null;
  staff_name: string; staff_area: string | null; asistencia: unknown; turnos?: unknown; ajuste?: number | string | null; propina_pagada?: boolean;
};

/**
 * Los recibos de una fila de mis_recibos: siempre el de nómina; el de propina solo cuando ya se pagó y es mayor que 0.
 * Turnos de esa semana desde mis_recibos (0014); sin turnos, los dias abiertos (`isOpen`), igual que expectedDays.
 * Si con eso las asistencias no dan lo pagado (cambio despues de pagar, pago de antes de la regla de 7 o del descanso), no se muestra "Tu semana".
 */
export function fromMisRecibos(row: MisRecibosRow, isOpen: (day: string) => boolean, rest = 0, hoy?: string): ReciboData[] {
  const lista = (Array.isArray(row.asistencia) ? (row.asistencia as { day: string; points: number | string }[]) : [])
    .map((a) => ({ day: a.day, points: Number(a.points) }))
    .filter((a) => a.points > 0);
  const dias = Number(row.dias);
  const days = weekDays(row.week);
  const suyos = Array.isArray(row.turnos) ? (row.turnos as string[]) : [];
  const turnos = suyos.length ? days.filter((d) => suyos.includes(d)) : days.filter(isOpen);
  const ajuste = Number(row.ajuste ?? 0);
  const calc = weekAttendance(days.map((day) => ({ points: lista.find((a) => a.day === day)?.points ?? 0, expected: turnos.includes(day) })), row.pago_fijo, ajuste, rest);
  // Pagado a media semana: hasta que la semana cierre, los días que faltan saldrían como faltas.
  const cuadra = round2(calc) === dias && (!hoy || days[6] <= hoy);
  const base = {
    id: row.id,
    nombre: row.staff_name,
    area: row.staff_area,
    week: row.week,
    pagoFijo: row.pago_fijo,
    asistencia: cuadra ? lista : null,
    turnos: cuadra ? turnos : null,
  };
  const nomina: ReciboData = { ...base, tipo: "nomina", monto: Number(row.nomina), firma: row.signed_name && row.signed_at ? { nombre: row.signed_name, fecha: row.signed_at, ruta: row.signed_firma ?? null } : null };
  const propina = Number(row.propina ?? 0);
  if (!row.propina_pagada || !(propina > 0)) return [nomina];
  return [nomina, { ...base, tipo: "propina", monto: propina, firma: row.propina_signed_name && row.propina_signed_at ? { nombre: row.propina_signed_name, fecha: row.propina_signed_at, ruta: row.propina_signed_firma ?? null } : null }];
}

export type Estado = "completo" | "medio" | "descanso" | "falta";

/** Los siete días de la semana con su estado, igual en pantalla y en PDF. Solo la nómina por sueldo, y solo si se sabe qué días vino. */
export function semanaDe(r: ReciboData): { day: string; points: number; estado: Estado }[] | null {
  const { asistencia, turnos } = r;
  if (r.tipo !== "nomina" || r.pagoFijo || !asistencia || !turnos) return null;
  return weekDays(r.week).map((day) => {
    const points = asistencia.find((a) => a.day === day)?.points ?? 0;
    const estado: Estado = points >= 1 ? "completo" : points > 0 ? "medio" : turnos.includes(day) ? "falta" : "descanso";
    return { day, points, estado };
  });
}

const stamp = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Mexico_City" });
/** "Firmado electrónicamente el 16 nov 2026, 10:42" */
export const firmadoTexto = (iso: string) => {
  const p = Object.fromEntries(stamp.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `Firmado electrónicamente el ${p.day} ${p.month.replace(".", "")} ${p.year}, ${p.hour}:${p.minute}`;
};

/** Las firmas dibujadas están en un bucket privado: liga firmada por 1 h para la vista y el PDF. Sin liga, queda el nombre en cursiva. */
export async function conFirmas(supabase: Pick<SupabaseClient, "storage">, recibos: ReciboData[]): Promise<ReciboData[]> {
  const rutas = recibos.flatMap((r) => (r.firma?.ruta ? [r.firma.ruta] : []));
  if (!rutas.length) return recibos;
  const { data } = await supabase.storage.from("firmas").createSignedUrls(rutas, 3600);
  const url = new Map((data ?? []).map((u) => [u.path, u.signedUrl]));
  return recibos.map((r) => {
    const u = r.firma?.ruta && url.get(r.firma.ruta);
    return u && r.firma ? { ...r, firma: { ...r.firma, url: u } } : r;
  });
}

/** Razón social y RFC de Ajustes (constancia fiscal). Opcionales. */
export type Fiscal = Pick<Settings, "razon_social" | "rfc">;
/** RFC de persona moral (12) o física (13), en mayúsculas. */
export const rfcValido = (rfc: string) => /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(rfc);
/** "Recibí de <razón social> (RFC …) la cantidad de …"; sin datos fiscales, con el nombre del restaurante. Igual en vista y PDF. */
export const recibiTexto = (r: Pick<ReciboData, "tipo" | "monto">, restaurant: string, when: string, f?: Fiscal) =>
  `Recibí de ${f?.razon_social || restaurant}${f?.rfc ? ` (RFC ${f.rfc})` : ""} la cantidad de ${money(r.monto)} por ${r.tipo === "propina" ? "propinas" : "sueldo"} de la ${when}.`;
