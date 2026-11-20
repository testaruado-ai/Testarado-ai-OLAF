import { parseDecimal } from "@/lib/format";
import { round2 } from "@/lib/reglas/dinero";

/** Ajuste nuevo para que el total quede como lo escribió Andrés; null si no vale (vacío, negativo o fuera del límite).
 *  `total` es el calculado hoy (ya con el ajuste) y `actual` el ajuste de ese total. */
export function ajusteParaTotal(text: string, { total, actual }: { total: number; actual: number }, limite: number): number | null {
  const escrito = parseDecimal(text);
  if (escrito === null || escrito < 0) return null;
  const delta = round2(escrito - (total - actual));
  return Math.abs(delta) > limite ? null : delta;
}
