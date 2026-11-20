import { round2 } from "./dinero";

/** Parte extra que quita una falta cuando el dueño cobra el descanso: 1 / dias abiertos. Apagado: 0. */
export const restFraction = (s: { falta_descanso?: boolean; closed_weekdays: number[] }): number =>
  s.falta_descanso ? 1 / (7 - s.closed_weekdays.length) : 0;

/**
 * Asistencias de la semana, como Olaf Herramientas: cada quien empieza con 7 (el descanso se paga).
 * Falta a un turno -(1 + rest), medio turno -(1/2)(1 + rest), dia de mas sin turno +lo trabajado. Si no vino ningun dia, 0.
 * `rest`: ver `restFraction` (0 = la falta solo quita el turno). Resultado a 2 decimales.
 * Pago fijo (eventual): solo lo que vino. Probado en su herramienta: $10,000 con 6.5 = $2,321.43; con 7.5 = $2,678.57.
 * `ajuste`: el ± del dueño (altas y bajas a media semana); nunca baja de 0.
 */
export function weekAttendance(days: { points: number; expected: boolean }[], fijo = false, ajuste = 0, rest = 0): number {
  const worked = days.reduce((a, d) => a + d.points, 0);
  const base = fijo || worked === 0 ? worked : days.reduce((a, d) => a + (d.expected ? (Math.min(d.points, 1) - 1) * (1 + rest) : d.points), 7);
  return round2(Math.max(0, base + ajuste));
}

/** Dias que a cada quien le toca venir: los de su horario; sin turnos esa semana, los dias abiertos. Despues de `until` (semana en curso) no cuentan. */
export function expectedDays(shifts: { staff_id: string; day: string }[], isOpen: (day: string) => boolean, until: string) {
  const mine = new Map<string, Set<string>>();
  for (const s of shifts) mine.set(s.staff_id, (mine.get(s.staff_id) ?? new Set<string>()).add(s.day));
  return (id: string, day: string): boolean => day <= until && (mine.get(id)?.has(day) ?? isOpen(day));
}

export const weeklyPay = (p: { monthly_salary: number; fixed_weekly: number | null }, days: number): number =>
  round2(p.fixed_weekly !== null ? (days > 0 ? p.fixed_weekly : 0) : (p.monthly_salary / 28) * days);
