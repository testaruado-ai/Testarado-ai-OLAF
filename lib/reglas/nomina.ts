import { round2 } from "./dinero";

/** Parte extra que quita una falta cuando el dueño cobra el descanso: 1 / dias abiertos. Apagado: 0. */
export const restFraction = (s: { falta_descanso?: boolean; closed_weekdays: number[] }): number =>
  s.falta_descanso ? 1 / (7 - s.closed_weekdays.length) : 0;

/**
 * Asistencias de la semana, como Olaf Herramientas: con todos sus turnos dan 7 (el descanso se paga).
 * Van sumando: cada dia que le tocaba y ya paso vale 7 / turnos (1.17 con 6 turnos), asi a media semana se ve lo ganado hasta hoy.
 * Falta a un turno -(1 + rest), medio turno -(1/2)(1 + rest), dia de mas sin turno +lo trabajado. Si no vino ningun dia, 0.
 * `days`: solo los dias que ya cuentan (`expected` = le tocaba y ya paso). `turnos`: los que le tocan en toda la semana; sin el dato, los de `days`.
 * `rest`: ver `restFraction` (0 = la falta solo quita el turno). Resultado sin redondear: es el que usa el dinero (`weekAttendance` lo redondea a 2 decimales para mostrar).
 * Pago fijo (eventual): solo lo que vino. Probado en su herramienta: $10,000 con 6.5 = $2,321.43; con 7.5 = $2,678.57.
 * `ajuste`: el ± del dueño; nunca baja de 0.
 */
export function weekAttendanceExact(days: { points: number; expected: boolean }[], fijo = false, ajuste = 0, rest = 0, turnos = days.filter((d) => d.expected).length): number {
  const worked = days.reduce((a, d) => a + d.points, 0);
  const base = fijo || worked === 0 ? worked : days.reduce((a, d) => a + (d.expected ? 7 / turnos - (1 - Math.min(d.points, 1)) * (1 + rest) : d.points), 0);
  return Math.max(0, base + ajuste);
}

/** Lo mismo a 2 decimales, para mostrar. El dinero se calcula con `weekAttendanceExact`. */
export const weekAttendance = (...a: Parameters<typeof weekAttendanceExact>): number => round2(weekAttendanceExact(...a));

/** Dias que le tocaba venir y ya pasaron; `turnos` cuenta los de toda la semana (para weekAttendance). */
export type Expected = ((id: string, day: string) => boolean) & { turnos?: (id: string, week: string[]) => number };

/** Dias que a cada quien le toca venir: los de su horario; sin turnos esa semana, los dias abiertos. Despues de `until` (semana en curso) no cuentan. */
export function expectedDays(shifts: { staff_id: string; day: string }[], isOpen: (day: string) => boolean, until: string): Expected {
  const mine = new Map<string, Set<string>>();
  for (const s of shifts) mine.set(s.staff_id, (mine.get(s.staff_id) ?? new Set<string>()).add(s.day));
  const leToca = (id: string, day: string): boolean => mine.get(id)?.has(day) ?? isOpen(day);
  return Object.assign((id: string, day: string): boolean => day <= until && leToca(id, day), {
    turnos: (id: string, week: string[]) => week.filter((d) => leToca(id, d)).length,
  });
}

export const weeklyPay = (p: { weekly_salary: number; fixed_weekly: number | null }, days: number): number =>
  round2(p.fixed_weekly !== null ? (days > 0 ? p.fixed_weekly : 0) : (p.weekly_salary / 7) * days);
