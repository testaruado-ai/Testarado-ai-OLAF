import { montoValido } from "@/lib/caja";
import { COLORS } from "./order-text";

/** stock = botellas cerradas + botella abierta (0 a .9), en décimas. */
export function partesStock(stock: number): { botellas: number; abierta: number } {
  const d = Math.max(0, Math.round(stock * 10));
  return { botellas: Math.floor(d / 10), abierta: (d % 10) / 10 };
}

export const juntarStock = (botellas: number, abierta: number) => Math.round((botellas + abierta) * 10) / 10;

export type VinoForm = { color: string; name: string; winery: string; grape: string };

export type PreciosForm = { cost: string; price: string; glass: string };

/** Costo por botella, precio de carta y precio por copa. Vacío = null (sin costo, o precio de carta por fórmula). */
export function validarPrecios(
  f: PreciosForm,
): { ok: true; value: { cost: number | null; bottle_price_override: number | null; glass_price: number | null } } | { ok: false; error: string } {
  const textos = [f.cost, f.price, f.glass].map((t) => t.trim());
  if (textos.some((t) => t && !montoValido(t))) return { ok: false, error: "Escribe los montos sin comas, por ejemplo 1500 o 1500.50." };
  // Un 0 saldría como $0.00 en la carta: sin monto se deja vacío.
  if (textos.some((t) => t && Number(t) === 0)) return { ok: false, error: "Los montos van mayores que 0; si no hay, deja el campo vacío." };
  const [cost, bottle_price_override, glass_price] = textos.map((t) => (t ? Number(t) : null));
  return { ok: true, value: { cost, bottle_price_override, glass_price } };
}

/** Proveedor más común entre los vinos; si ninguno tiene, el primero de la lista (o "" sin proveedores). */
export function proveedorComun(vinos: { supplier_id: string | null }[], proveedores: { id: string }[]): string {
  const cuenta = new Map<string, number>();
  for (const v of vinos) if (v.supplier_id) cuenta.set(v.supplier_id, (cuenta.get(v.supplier_id) ?? 0) + 1);
  return [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0] ?? proveedores[0]?.id ?? "";
}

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
