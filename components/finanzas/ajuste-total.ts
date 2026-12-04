import { parseDecimal } from "@/lib/format";

/** El número que Andrés escribe en Asistencia, para dejarlo fijo: 0 o más, hasta `max`, a 2 decimales; null si no vale. */
export function numeroFijo(text: string, max: number): number | null {
  const n = parseDecimal(text);
  return n === null || n < 0 || n > max ? null : n;
}
