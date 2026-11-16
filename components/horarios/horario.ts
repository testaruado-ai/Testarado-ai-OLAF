import { shiftWeek } from "@/lib/reglas/semana";
import { longDateEs } from "@/components/vinos/order-doc";

export type Person = { id: string; name: string; area: string | null };
export type Shift = { staff_id: string; day: string; starts_at: string; ends_at: string | null };

export const CIERRE = "Cierre";
/** "07:00" ... "23:30", cada 30 min. */
export const TIMES: string[] = Array.from({ length: 34 }, (_, i) => {
  const m = 7 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${m % 60 ? "30" : "00"}`;
});

/** La BD regresa "HH:MM:SS"; la pantalla y el PDF usan "HH:MM". */
export const fmtTime = (t: string) => t.slice(0, 5);

/** Entrada + 8 h; null (Cierre) si pasa de 23:30. */
export function defaultEnd(start: string): string | null {
  const end = TIMES[TIMES.indexOf(start) + 16];
  return end ?? null;
}

/** Horas posteriores a la entrada y, al final, Cierre. */
export const endOptions = (start: string): string[] => [...TIMES.filter((t) => t > start), CIERRE];

const AREA_ORDER = ["cocina", "sala", "barra", "loza"];
const rank = (a: string | null) => (a === null ? 2 : AREA_ORDER.includes(a) ? 0 : 1);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Areas en orden fijo, luego alfabetico, sin area al final como "Otros" (area ""). Personas por nombre. */
export function areaGroups<P extends Person>(people: P[]): { area: string; label: string; people: P[] }[] {
  const areas = [...new Set(people.map((p) => p.area))].sort(
    (a, b) => rank(a) - rank(b) || (rank(a) === 0 ? AREA_ORDER.indexOf(a!) - AREA_ORDER.indexOf(b!) : (a ?? "").localeCompare(b ?? "", "es")),
  );
  return areas.map((a) => ({
    area: a ?? "",
    label: a === null ? "Otros" : cap(a),
    people: people.filter((p) => p.area === a).sort((x, y) => x.name.localeCompare(y.name, "es")),
  }));
}

export function daySummary(people: Person[], shifts: Shift[], day: string) {
  const ids = new Set(people.map((p) => p.id));
  const mine = shifts.filter((s) => s.day === day && ids.has(s.staff_id));
  const on = new Set(mine.map((s) => s.staff_id)).size;
  // Sin ningun turno el dia no tiene horario todavia: nadie "descansa".
  return { on, closing: mine.filter((s) => s.ends_at === null).length, resting: on ? people.length - on : 0 };
}

/** Filas a insertar: turnos de la semana anterior movidos +7 dias, solo en huecos, dias abiertos y personal activo. */
export function copyFromPrevious(people: Person[], prev: Shift[], current: Shift[], days: string[], closed: (day: string) => boolean): Shift[] {
  const active = new Set(people.map((p) => p.id));
  const taken = new Set(current.map((s) => `${s.staff_id}|${s.day}`));
  return prev
    .map((s) => ({ ...s, day: shiftWeek(s.day, 1), starts_at: fmtTime(s.starts_at), ends_at: s.ends_at && fmtTime(s.ends_at) }))
    .filter((s) => active.has(s.staff_id) && days.includes(s.day) && !closed(s.day) && !taken.has(`${s.staff_id}|${s.day}`));
}

const dateEs = (iso: string, opt: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-MX", { ...opt, timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");
/** "martes" / "miércoles" */
export const weekdayEs = (iso: string) => dateEs(iso, { weekday: "long" });

/** Horario_Olaf_Osteria_Martes_17_Noviembre_2026.pdf; en "semana" y "mes" (4 semanas) iso es el lunes. */
export function horarioFileName(restaurant: string, iso: string, kind: "dia" | "semana" | "mes"): string {
  const name = plain(restaurant).split(/\s+/).map((w) => w.replace(/[^A-Za-z0-9]/g, "")).filter(Boolean).join("_");
  const lead = kind === "mes" ? "4_Semanas" : kind === "semana" ? "Semana" : cap(plain(weekdayEs(iso)));
  const [y, , d] = iso.split("-");
  return `Horario_${name}_${lead}_${Number(d)}_${cap(plain(dateEs(iso, { month: "long" })))}_${y}.pdf`;
}

/** "semana del 16 al 22 de noviembre de 2026" (o "del 30 de noviembre al 6 de diciembre de 2026"); `days` = los 7 dias. */
export function weekWhen(days: string[]): string {
  const [a, b] = [days[0], days[days.length - 1]];
  return `semana del ${a.slice(5, 7) === b.slice(5, 7) ? Number(a.slice(8)) : longDateEs(a).replace(/ de \d{4}$/, "")} al ${longDateEs(b)}`;
}
