import { money, num } from "@/lib/format";
import { round2 } from "@/lib/reglas/dinero";
import { shiftWeek, weekDays } from "@/lib/reglas/semana";
import type { Marca } from "@/lib/reglas/asistencia";
import { expectedDays, weekAttendanceExact, weeklyPay, type Expected } from "@/lib/reglas/nomina";
import { netPool, tipPool, tipShares } from "@/lib/reglas/propinas";
import { daySale, weekTotals, type SaleDay } from "@/lib/reglas/ventas";
import { pointKey, type Person, type Points } from "./types";

export type Tone = "down" | "ref" | "ok" | "none";

export const stepTone = (n: number, m: number): Tone => (m === 0 ? "none" : n === 0 ? "down" : n < m ? "ref" : "ok");

/** Dias abiertos hasta hoy. */
export const countableDays = (days: string[], closed: (day: string) => boolean, today: string): string[] =>
  days.filter((d) => !closed(d) && d <= today);

/** Semana pasada a comparar: en la semana en curso solo los mismos dias transcurridos; si no, completa. */
export const prevElapsed = (days: string[], prevDays: string[], today: string): string[] =>
  days.includes(today) ? prevDays.slice(0, days.filter((d) => d <= today).length) : prevDays;

/** Semana por defecto: la actual, o la anterior si aun no tiene dias contables (p. ej. lunes cerrado). */
export const defaultWeek = (current: string, today: string, closed: (day: string) => boolean): string =>
  countableDays(weekDays(current), closed, today).length === 0 ? shiftWeek(current, -1) : current;

// --- Venta ---

export type SaleAlert = { day: string; kind: "falta" | "alto" | "bajo"; total: number; normal: number };

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function saleAlerts(rows: SaleDay[], countable: string[]): SaleAlert[] {
  const totals = new Map(rows.map((r) => [r.day, daySale(r)]));
  const out: SaleAlert[] = countable
    .filter((d) => !(totals.get(d) ?? 0))
    .map((day) => ({ day, kind: "falta", total: 0, normal: 0 }));
  const withSale = [...totals].filter(([, t]) => t > 0);
  if (withSale.length >= 3) {
    for (const [day, total] of withSale) {
      const normal = median(withSale.filter(([d]) => d !== day).map(([, t]) => t));
      if (total > normal * 3) out.push({ day, kind: "alto", total, normal });
      else if (total < normal / 3) out.push({ day, kind: "bajo", total, normal });
    }
  }
  return out;
}

const shortDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  const wd = new Intl.DateTimeFormat("es-MX", { weekday: "short", timeZone: "UTC" }).format(d).replace(".", "");
  return `${wd} ${d.getUTCDate()}`;
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function saleAlertText(a: SaleAlert): string {
  if (a.kind === "falta") return `Falta la venta del ${shortDay(a.day)}`;
  const head = `${cap(shortDay(a.day))}: ${money(a.total)}`;
  return a.kind === "alto"
    ? `${head}, más del triple de lo normal (${money(a.normal)}). ¿Un cero de más?`
    : `${head}, menos de un tercio de lo normal`;
}

// --- Asistencia contra horario ---

export type Mark = { staff_id: string; day: string };
export type Shift = Mark & { starts_at: string };

/** Solo dias contables sin ninguna fila manual (aunque valga 0): ahi "sin fila" puede ser una falta. Las filas de marcas no cuentan: ahí también se llena a quien no tiene fila. */
export function fillFromShifts(input: {
  activeIds: string[];
  shifts: Mark[];
  attendance: (Mark & { source: string })[];
  countable: string[];
}): { staff_id: string; day: string; points: 1 }[] {
  const captured = new Set(input.attendance.filter((a) => a.source === "manual").map((a) => a.day));
  const seen = new Set<string>();
  const out: { staff_id: string; day: string; points: 1 }[] = [];
  for (const s of input.shifts) {
    const key = pointKey(s.staff_id, s.day);
    if (!input.countable.includes(s.day) || captured.has(s.day) || !input.activeIds.includes(s.staff_id) || seen.has(key)) continue;
    seen.add(key);
    out.push({ staff_id: s.staff_id, day: s.day, points: 1 });
  }
  return out;
}

/** Casillas distintas al horario, solo en dias con algun turno. */
export function scheduleDiffs(points: Points, shifts: Mark[], staffIds: string[], days: string[]): Set<string> {
  const shiftKeys = new Set(shifts.map((s) => pointKey(s.staff_id, s.day)));
  const out = new Set<string>();
  for (const day of days) {
    if (!shifts.some((s) => s.day === day)) continue;
    for (const id of staffIds) {
      const key = pointKey(id, day);
      const p = points[key] ?? 0;
      if (shiftKeys.has(key) ? p < 1 : p > 0) out.add(key);
    }
  }
  return out;
}

/** "Entrada 14:58 · Salida 23:10 · 8.2 h": solo lo que exista. */
export function detalleCelda(marcas: Marca[], tz: string): string {
  const hora = (iso: string) => new Intl.DateTimeFormat("es-MX", { timeZone: tz, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  const entrada = marcas.find((x) => x.kind === "entrada");
  const salida = marcas.findLast((x) => x.kind === "salida");
  const out: string[] = [];
  if (entrada) out.push(`Entrada ${hora(entrada.at)}`);
  if (salida) out.push(`Salida ${hora(salida.at)}`);
  if (entrada && salida) out.push(`${((Date.parse(salida.at) - Date.parse(entrada.at)) / 3.6e6).toFixed(1)} h`);
  return out.join(" · ");
}

// --- Pagar ---

export function weekPeople(staff: Person[], points: Points, days: string[], paidIds: string[]): Person[] {
  return staff.filter(
    (p) => p.active || paidIds.includes(p.id) || days.some((d) => (points[pointKey(p.id, d)] ?? 0) > 0),
  );
}

export type Paid = {
  staff_id: string; dias: number; puntos: number; nomina: number; propina: number;
  // Congelado al pagar y firma del recibo; opcionales porque el insert del pago no los manda.
  sueldo_semanal?: number | null; pago_fijo?: boolean | null; bolsa?: number | null; puntos_total?: number | null; signed_at?: string | null; signed_name?: string | null; propina_paid_at?: string | null;
  signed_firma?: string | null; // ruta del PNG en el bucket privado "firmas"
  // Los días del recibo de nómina congelados al firmar (0064); null = sin foto.
  signed_asistencia?: { day: string; points: number | string }[] | null; signed_turnos?: string[] | null; signed_ajuste?: number | null;
  propina_signed_at?: string | null; propina_signed_name?: string | null; propina_signed_firma?: string | null; // la firma del recibo de propina
};
export type PayRow = {
  person: Person;
  days: number;
  points: number;
  nomina: number;
  propina: number;
  /** La propina calculada hoy, aunque lo pagado esté congelado. */
  propinaHoy: number;
  total: number;
  paid: Paid | null;
  now: { nomina: number; propina: number; total: number } | null;
};

/**
 * `expected`: dias que a cada quien le tocaba venir (ver expectedDays); `ajuste`: el ± del dueño por persona. Con eso salen las asistencias de la semana.
 * `fijo` y `tipFijo`: el número que el dueño escribió para la semana (asistencias y puntos de propina). Mandan sobre el cálculo y no se mueven; 0 es un valor.
 */
export function payRows(input: { people: Person[]; points: Points; days: string[]; pool: number; paid: Paid[]; expected: Expected; ajuste?: Record<string, number>; rest?: number; tipAjuste?: Record<string, number>; fijo?: Record<string, number>; tipFijo?: Record<string, number> }) {
  const { people, points, days, pool, paid, expected, ajuste = {}, rest = 0, tipAjuste = {}, fijo = {}, tipFijo = {} } = input;
  const base = people.map((person) => {
    const sueldo = person.fixed_weekly === null; // pago fijo semanal no usa asistencias: un número fijo de antes no le aplica
    const asis = (sueldo ? fijo[person.id] : undefined) ?? weekAttendanceExact(days.map((d) => ({ points: points[pointKey(person.id, d)] ?? 0, expected: expected(person.id, d) })), person.fixed_weekly !== null, ajuste[person.id] ?? 0, rest, expected.turnos?.(person.id, days));
    // Puntos: asistencias + ajuste fijo de la persona (solo si vino) + ajuste de la semana; nunca bajan de 0. Si el dueño los escribió, esos.
    return { person, asis, days: round2(asis), points: person.gets_tips ? ((sueldo ? tipFijo[person.id] : undefined) ?? Math.max(0, round2(asis + (asis > 0 ? person.tip_offset : 0) + (tipAjuste[person.id] ?? 0)))) : 0 };
  });
  const { pointValue, shares } = tipShares(pool, base.filter((b) => b.person.gets_tips && b.points > 0).map((b) => ({ id: b.person.id, points: b.points })));
  const rows: PayRow[] = [];
  for (const { asis, ...b } of base) {
    const nomina = weeklyPay(b.person, asis);
    const propina = shares.find((s) => s.id === b.person.id)?.amount ?? 0;
    const total = round2(nomina + propina);
    const p = paid.find((x) => x.staff_id === b.person.id) ?? null;
    if (!p) {
      if (total > 0) rows.push({ ...b, nomina, propina, propinaHoy: propina, total, paid: null, now: null });
      continue;
    }
    // Lo pagado queda congelado; un cambio solo de sueldo no cuenta como cambio.
    // Propina aun sin pagar: se ve la de hoy, que es la que se guardara al marcarla.
    const open = !p.propina_paid_at;
    const tip = open ? propina : p.propina;
    const changed = p.dias !== b.days || p.puntos !== b.points || (!open && p.propina !== propina);
    const now = changed && round2(nomina + propina) !== round2(p.nomina + tip) ? { nomina, propina, total } : null;
    rows.push({ ...b, nomina: p.nomina, propina: tip, propinaHoy: propina, total: round2(p.nomina + tip), paid: p, now });
  }
  return { rows, pointValue, totalPoints: base.reduce((a, b) => a + b.points, 0), asistencias: Object.fromEntries(base.map((b) => [b.person.id, b.days])), puntos: Object.fromEntries(base.map((b) => [b.person.id, b.points])) };
}

/** Filas de Pagar de una semana, igual que Finanzas: bolsa neta de la venta y payRows con lo esperado hasta `today`. Pantalla y asistente. */
export function pagoSemana(i: {
  staff: Person[]; sales: SaleDay[]; points: Points; shifts: Mark[]; paid: Paid[]; ajuste: Record<string, number>; tipAjuste: Record<string, number>; fijo?: Record<string, number>; tipFijo?: Record<string, number>;
  deductions: number[]; days: string[]; today: string; closed: (day: string) => boolean; tipPct: number; rest: number; fee?: number;
}) {
  const pool = netPool(tipPool(weekTotals(i.sales.filter((s) => i.days.includes(s.day))).ingreso, i.tipPct, i.fee), i.deductions);
  const people = weekPeople(i.staff, i.points, i.days, i.paid.map((p) => p.staff_id));
  const expected = expectedDays(i.shifts, (d) => !i.closed(d), i.today);
  return { pool, ...payRows({ people, points: i.points, days: i.days, pool, paid: i.paid, expected, ajuste: i.ajuste, rest: i.rest, tipAjuste: i.tipAjuste, fijo: i.fijo, tipFijo: i.tipFijo }) };
}

/** Lo que guarda "Nómina pagada" de una fila. Quien no lleva puntos de propina queda con la propina pagada de una vez;
 * con puntos y la bolsa todavía en $0 se deja abierta, para marcarla cuando entre la venta. */
export const pagoNomina = (r: PayRow, pool: number, totalPoints: number, ahora: string): Paid => ({
  staff_id: r.person.id, dias: r.days, puntos: r.points, nomina: r.nomina, propina: r.propina,
  sueldo_semanal: r.person.weekly_salary, pago_fijo: r.person.fixed_weekly !== null, bolsa: pool, puntos_total: totalPoints,
  propina_paid_at: r.propina > 0 || r.points > 0 ? null : ahora,
});

/** Lo que cambia "Propina pagada": congela la propina de hoy. */
export const pagoPropina = (r: PayRow, pool: number, totalPoints: number, ahora: string) => ({
  propina: r.propinaHoy, bolsa: pool, puntos: r.points, puntos_total: totalPoints, propina_paid_at: ahora,
});

/** Fila con casilla de propina: tiene propina, o ya tiene nómina pagada y la propina sigue abierta. */
export const hasTip = (r: PayRow): boolean => r.propina > 0 || !!(r.paid && !r.paid.propina_paid_at);

export function payTotals(rows: PayRow[]) {
  const sum = (f: (r: PayRow) => number) => round2(rows.reduce((a, r) => a + f(r), 0));
  return {
    nomina: sum((r) => r.nomina),
    propina: sum((r) => r.propina),
    total: sum((r) => r.total),
    paid: rows.filter((r) => r.paid).length,
    payable: rows.filter((r) => r.total > 0 || r.paid).length,
    propinaPayable: rows.filter(hasTip).length,
    propinaPaid: rows.filter((r) => hasTip(r) && r.paid?.propina_paid_at).length,
    signed: rows.filter((r) => r.paid?.signed_at).length,
    propinaSigned: rows.filter((r) => r.paid?.propina_signed_at).length,
  };
}

/** Quitar el pago de nómina: ya no se puede si cualquiera de los dos recibos está firmado. */
export const nominaBloqueada = (p: Pick<Paid, "signed_at" | "propina_signed_at"> | null | undefined): boolean => !!(p?.signed_at || p?.propina_signed_at);
/** La propina se paga o se corrige con el pago hecho y mientras su recibo no esté firmado. */
export const propinaBloqueada = (p: Pick<Paid, "propina_signed_at"> | null | undefined): boolean => !p || !!p.propina_signed_at;

/** "3 nóminas firmadas · 2 propinas firmadas" */
export const firmadasTexto = (nominas: number, propinas: number) =>
  `${nominas} ${nominas === 1 ? "nómina firmada" : "nóminas firmadas"} · ${propinas} ${propinas === 1 ? "propina firmada" : "propinas firmadas"}`;

// --- Secciones ---

export type Section = "venta" | "asistencia" | "pagar" | "reporte";

export function sectionToOpen(t: { venta: Tone; asistencia: Tone; pagado: Tone }): Section {
  const pending = (x: Tone) => x === "down" || x === "ref";
  return pending(t.venta) ? "venta" : pending(t.asistencia) ? "asistencia" : "pagar";
}

const SECTIONS: Section[] = ["venta", "asistencia", "pagar", "reporte"];
const OLD_TABS: Record<string, Section> = { ventas: "venta", propinas: "asistencia", nomina: "pagar" };

export function sectionFromParams(sp: { seccion?: string; tab?: string }): Section | null {
  return SECTIONS.find((s) => s === sp.seccion) ?? OLD_TABS[sp.tab ?? ""] ?? null;
}

// --- Equipo y PDF ---

/** Sueldo semanal mas comun del area entre activos con sueldo (sin pago fijo); empate gana el primero. */
export function defaultSalary(staff: Person[], area: string): number | null {
  const counts = new Map<number, number>();
  for (const p of staff) if (p.active && p.fixed_weekly === null && p.area === area) counts.set(p.weekly_salary, (counts.get(p.weekly_salary) ?? 0) + 1);
  let best: number | null = null;
  for (const [salary, n] of counts) if (best === null || n > counts.get(best)!) best = salary;
  return best;
}

export function nominaFileName(restaurant: string, weekIso: string, prefix: "Nomina" | "Recibos" | "Recibo" | "Propinas" | "Propina" = "Nomina"): string {
  const d = new Date(`${weekIso}T00:00:00Z`);
  const month = cap(new Intl.DateTimeFormat("es-MX", { month: "long", timeZone: "UTC" }).format(d));
  const name = restaurant.normalize("NFD").replace(/\p{M}/gu, "").trim().replace(/\s+/g, "_");
  return `${prefix}_${name}_${d.getUTCDate()}_${month}_${d.getUTCFullYear()}.pdf`;
}

/** Linea de la bolsa (Pagar y PDF): la parte de descuentos solo sale si hay. */
export function bolsaLine(i: { tipPct: number; fee?: number; ingreso: number; gross: number; deductions: number; net: number; totalPoints: number; pointValue: number }): string {
  const desc = i.deductions > 0 ? ` − descuentos ${money(i.deductions)} = ${money(i.net)}` : "";
  // Con comisión se ve la cuenta de Andrés: ingreso − comisión, y de eso el porcentaje.
  const base = i.fee ? `${money(round2(i.ingreso * (1 - i.fee)))} (ingreso ${money(i.ingreso)} − ${Math.round(i.fee * 10000) / 100}% de comisión)` : money(i.ingreso);
  return `Bolsa ${Math.round(i.tipPct * 1000) / 10}% de ${base} = ${money(i.gross)}${desc} · ${num(i.totalPoints)} puntos · ${money(i.pointValue)} el punto`;
}
