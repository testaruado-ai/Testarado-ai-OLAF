import { COLORS } from "./order-text";

/** stock = botellas cerradas + botella abierta (0 a .9), en décimas. */
export function partesStock(stock: number): { botellas: number; abierta: number } {
  const d = Math.max(0, Math.round(stock * 10));
  return { botellas: Math.floor(d / 10), abierta: (d % 10) / 10 };
}

export const juntarStock = (botellas: number, abierta: number) => Math.round((botellas + abierta) * 10) / 10;

export type VinoForm = { color: string; name: string; winery: string; grape: string };

const clave = (s: string | null) => (s ?? "").trim().toLocaleLowerCase("es");

/** `otros`: los demás vinos (sin el que se edita). */
export function validarVino(
  f: VinoForm,
  otros: { name: string; winery: string | null }[],
): { ok: true; value: { color: string | null; name: string; winery: string | null; grape: string | null } } | { ok: false; error: string } {
  const name = f.name.trim();
  if (!name) return { ok: false, error: "Escribe el nombre." };
  if (name.length > 120) return { ok: false, error: "El nombre es muy largo." };
  if (f.color && !COLORS.some((c) => c.key === f.color)) return { ok: false, error: "Elige un tipo de la lista." };
  if (otros.some((o) => clave(o.name) === clave(name) && clave(o.winery) === clave(f.winery))) return { ok: false, error: "Ya existe." };
  return { ok: true, value: { color: f.color || null, name, winery: f.winery.trim() || null, grape: f.grape.trim() || null } };
}
