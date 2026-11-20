const mxn = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const number = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** $12,164.23 */
export const money = (n: number) => mxn.format(n);

/** 1,234.5 */
export const num = (n: number) => number.format(n);

/** Recibe puntos porcentuales (12.3 → "12.3%"); null → "—". */
export const pct = (n: number | null) => (n === null ? "—" : `${percent.format(n)}%`);

/** Fecha de calendario YYYY-MM-DD → "dom 15 de nov". */
export const dateEs = (iso: string) => date.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));

/** Texto de un campo numerico: acepta "7.2" o "7,2"; vacio o no numero → null; a 2 decimales. */
export function parseDecimal(text: string): number | null {
  const t = text.trim().replace(",", ".").replace("−", "-");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}
