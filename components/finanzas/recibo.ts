import type { SupabaseClient } from "@supabase/supabase-js";
import { money, num } from "@/lib/format";
import { round2 } from "@/lib/reglas/dinero";
import { weekAttendance } from "@/lib/reglas/nomina";
import { weekDays } from "@/lib/reglas/semana";
import type { Settings } from "@/lib/tenant";
import { nombreCompleto } from "@/lib/usuarios";
import type { PayRow } from "./cierre";
import { pointKey, type Points } from "./types";

export type ReciboData = {
  id: string;
  nombre: string;
  area: string | null;
  week: string;
  dias: number; // asistencias de la semana (base 7); en pago fijo, lo que vino
  puntos: number;
  nomina: number;
  propina: number;
  propinaPagada: boolean; // falso: la propina se oculta hasta que se paga
  total: number;
  sueldoMensual: number;
  pagoFijo: boolean;
  bolsa: number;
  puntosTotal: number;
  asistencia: { day: string; points: number }[] | null;
  turnos: string[] | null; // dias que le tocaba venir; con asistencia arman "Tu semana"
  ajuste: number; // el ± del dueño esa semana (altas y bajas)
  descanso?: number; // fraccion extra que quita cada falta (0 = regla apagada)
  // ruta: PNG de la firma dibujada en el bucket privado "firmas" (los recibos viejos no tienen); url: liga para verla.
  firma: { nombre: string; fecha: string; ruta?: string | null; url?: string } | null;
};

/** Lo congelado del pago manda; si aun no hay (o no se guardo), lo actual. */
export function fromPayRow(r: PayRow, ctx: { week: string; days: string[]; points: Points; pool: number; totalPoints: number; expected: (id: string, day: string) => boolean; ajuste?: Record<string, number>; rest?: number; enCurso?: boolean; fijo?: Record<string, number> }): ReciboData {
  const p = r.paid;
  const tipOpen = !!p && !p.propina_paid_at; // propina de hoy: bolsa y puntos de hoy
  return {
    id: r.person.id,
    nombre: nombreCompleto(r.person),
    area: r.person.area,
    week: ctx.week,
    dias: p?.dias ?? r.days,
    puntos: tipOpen ? r.points : p?.puntos ?? r.points,
    nomina: r.nomina,
    propina: r.propina,
    propinaPagada: true,
    total: r.total,
    sueldoMensual: p?.sueldo_mensual ?? r.person.monthly_salary,
    pagoFijo: p?.pago_fijo ?? r.person.fixed_weekly !== null,
    bolsa: tipOpen ? ctx.pool : p?.bolsa ?? ctx.pool,
    puntosTotal: tipOpen ? ctx.totalPoints : p?.puntos_total ?? ctx.totalPoints,
    // Si la asistencia cambio despues de pagar, la de hoy no cuadraria con lo pagado.
    // Con la semana en curso las asistencias son lo que va, y un número fijo lo puso el dueño: "De 7: faltaste…" no lo explicaría.
    asistencia: r.now || ctx.enCurso || ctx.fijo?.[r.person.id] !== undefined
      ? null
      : ctx.days.map((day) => ({ day, points: ctx.points[pointKey(r.person.id, day)] ?? 0 })).filter((a) => a.points > 0),
    turnos: r.now || ctx.enCurso || ctx.fijo?.[r.person.id] !== undefined ? null : ctx.days.filter((day) => ctx.expected(r.person.id, day)),
    ajuste: ctx.ajuste?.[r.person.id] ?? 0,
    descanso: ctx.rest ?? 0,
    firma: p?.signed_name && p.signed_at ? { nombre: p.signed_name, fecha: p.signed_at, ruta: p.signed_firma ?? null } : null,
  };
}

type MisRecibosRow = {
  id: string; week: string; dias: number | string; puntos: number | string; nomina: number | string; propina: number | string | null;
  sueldo_mensual: number | string; pago_fijo: boolean; bolsa: number | string | null; puntos_total: number | string | null;
  signed_at: string | null; signed_name: string | null; staff_name: string; staff_area: string | null; asistencia: unknown;
  turnos?: unknown; ajuste?: number | string | null; propina_pagada?: boolean; signed_firma?: string | null;
};

/**
 * Turnos de esa semana desde mis_recibos (0014); sin turnos, los dias abiertos (`isOpen`), igual que expectedDays.
 * Si con eso las asistencias no dan lo pagado (cambio despues de pagar, pago de antes de la regla de 7 o del descanso), no se muestra "Tu semana".
 */
export function fromMisRecibos(row: MisRecibosRow, isOpen: (day: string) => boolean, rest = 0, hoy?: string): ReciboData {
  const nomina = Number(row.nomina);
  const propina = Number(row.propina);
  const lista = (Array.isArray(row.asistencia) ? (row.asistencia as { day: string; points: number | string }[]) : [])
    .map((a) => ({ day: a.day, points: Number(a.points) }))
    .filter((a) => a.points > 0);
  const dias = Number(row.dias);
  const puntos = Number(row.puntos);
  const days = weekDays(row.week);
  const suyos = Array.isArray(row.turnos) ? (row.turnos as string[]) : [];
  const turnos = suyos.length ? days.filter((d) => suyos.includes(d)) : days.filter(isOpen);
  const ajuste = Number(row.ajuste ?? 0);
  const calc = weekAttendance(days.map((day) => ({ points: lista.find((a) => a.day === day)?.points ?? 0, expected: turnos.includes(day) })), row.pago_fijo, ajuste, rest);
  // Pagado a media semana: hasta que la semana cierre, los días que faltan saldrían como faltas.
  const cuadra = round2(calc) === dias && (!hoy || days[6] <= hoy); // los puntos ya pueden diferir de las asistencias
  return {
    id: row.id,
    nombre: row.staff_name,
    area: row.staff_area,
    week: row.week,
    dias,
    puntos,
    nomina,
    propina,
    propinaPagada: row.propina_pagada ?? true,
    total: round2(nomina + propina),
    sueldoMensual: Number(row.sueldo_mensual),
    pagoFijo: row.pago_fijo,
    bolsa: Number(row.bolsa),
    puntosTotal: Number(row.puntos_total),
    asistencia: cuadra ? lista : null,
    turnos: cuadra ? turnos : null,
    ajuste,
    descanso: rest,
    firma: row.signed_name && row.signed_at ? { nombre: row.signed_name, fecha: row.signed_at, ruta: row.signed_firma ?? null } : null,
  };
}

export type Estado = "completo" | "medio" | "descanso" | "falta";
const corto = new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", timeZone: "UTC" });
const diaCorto = (d: string) => corto.format(new Date(`${d}T00:00:00Z`)).replace(".", "");

/** Desglose en palabras, igual en pantalla y en PDF. Semanal = mensual ÷ 4; la asistencia = semanal ÷ 7 (= mensual ÷ 28, la regla de pago). */
export function desglose(r: ReciboData) {
  const { asistencia, turnos } = r;
  // Pago fijo: no hay base de 7 ni descanso pagado, basta con los dias trabajados.
  const semana =
    asistencia && turnos && !r.pagoFijo
      ? weekDays(r.week).map((day) => {
          const points = asistencia.find((a) => a.day === day)?.points ?? 0;
          const estado: Estado = points >= 1 ? "completo" : points > 0 ? "medio" : turnos.includes(day) ? "falta" : "descanso";
          return { day, points, estado };
        })
      : null;
  // Contra la base de 7: que se vea por que le tocan esas asistencias.
  const n = r.descanso ? Math.round(1 / r.descanso) : 0;
  const falta = n ? "−1 y 1/" + n + " del descanso" : "−1";
  const medio = n ? "−½ y 1/" + 2 * n + " del descanso" : "−½";
  const ajustes = (semana ?? []).flatMap(({ day, points }) => {
    const turno = turnos?.includes(day);
    if (turno && points < 1) return [points > 0 ? `medio turno el ${diaCorto(day)} (${medio})` : `faltaste el ${diaCorto(day)} (${falta})`];
    if (!turno && points > 0) return [`día de más el ${diaCorto(day)} (+${points < 1 ? "½" : "1"})`];
    return [];
  });
  if (r.ajuste) ajustes.push(`ajuste (${r.ajuste > 0 ? "+" : "−"}${num(Math.abs(r.ajuste))})`);
  return {
    semana,
    asistencias: r.pagoFijo ? `Trabajaste ${num(r.dias)} ${r.dias === 1 ? "día" : "días"}` : `Asistencias de la semana: ${num(r.dias)}`,
    detalle: r.pagoFijo || !semana ? null : ajustes.length ? `De 7: ${ajustes.join(", ")}.` : "Semana completa: 7. Tu descanso se paga.",
    sueldo: r.pagoFijo
      ? ["Pago fijo de la semana."]
      : [`Tu sueldo semanal es de ${money(round2(r.sueldoMensual / 4))} (7 asistencias).`, `Cada asistencia vale ${money(round2(r.sueldoMensual / 28))}; el medio turno, la mitad.`],
    propina:
      r.propinaPagada && r.propina > 0 && r.puntosTotal > 0
        ? [
            !r.pagoFijo && r.puntos !== r.dias
              ? `Juntaste ${num(r.puntos)} puntos: ${num(r.dias)} asistencias y ${r.puntos > r.dias ? "+" : "−"}${num(Math.abs(r.puntos - r.dias))} de ajuste de propina.`
              : `Juntaste ${num(r.puntos)} ${r.puntos === 1 ? "punto" : "puntos"}, uno por asistencia.`,
            `Cada punto valió ${money(round2(r.bolsa / r.puntosTotal))}.`,
            `La bolsa de la semana fue de ${money(r.bolsa)}, repartida entre los ${num(r.puntosTotal)} puntos de todo el equipo.`,
          ]
        : null,
    suma: r.propinaPagada && r.propina > 0 ? `Sueldo ${money(r.nomina)} + Propina ${money(r.propina)}` : null,
  };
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
export const recibiTexto = (r: ReciboData, restaurant: string, when: string, f?: Fiscal) =>
  `Recibí de ${f?.razon_social || restaurant}${f?.rfc ? ` (RFC ${f.rfc})` : ""} la cantidad de ${money(r.total)} por ${r.propina > 0 ? "sueldo y propinas" : "sueldo"} de la ${when}.`;
