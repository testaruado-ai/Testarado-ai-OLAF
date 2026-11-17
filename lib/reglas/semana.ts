const DAY = 86_400_000;

const isoToMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const msToIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Fecha local YYYY-MM-DD de `d` en la zona `tz`. */
export const todayIso = (d: Date, tz: string): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);

/** Fecha ISO del lunes de la semana de `d`, vista en la zona `tz`. */
export function weekStart(d: Date, tz: string): string {
  const ms = isoToMs(todayIso(d, tz));
  const dow = (new Date(ms).getUTCDay() + 6) % 7; // lunes = 0
  return msToIso(ms - dow * DAY);
}

export const weekDays = (weekStartIso: string): string[] =>
  Array.from({ length: 7 }, (_, i) => msToIso(isoToMs(weekStartIso) + i * DAY));

export const shiftWeek = (weekStartIso: string, weeks: number): string =>
  msToIso(isoToMs(weekStartIso) + weeks * 7 * DAY);

export const pctChange = (current: number, previous: number): number | null =>
  previous === 0 ? null : Math.round(((current - previous) / previous) * 1000) / 10;

/** `?semana=` valido (fecha ISO real que cae en lunes) o `fallback`. */
export function parseWeek(param: string | undefined, fallback: string): string {
  if (!param || !/^\d{4}-\d{2}-\d{2}$/.test(param)) return fallback;
  const d = new Date(`${param}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || msToIso(d.getTime()) !== param || d.getUTCDay() !== 1 ? fallback : param;
}

/** `?semana=` valido y no posterior a la semana abierta `openWeek`. */
export function pickWeek(param: string | undefined, openWeek: string): string {
  const w = parseWeek(param, openWeek);
  return w > openWeek ? openWeek : w;
}
