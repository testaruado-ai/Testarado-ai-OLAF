export type ProductoForm = { name: string; section: string; unit: string; min: string; max: string };

type Valor = { name: string; section: string; unit: string; min_qty: number | null; max_qty: number | null };

const clave = (s: string) => s.trim().toLocaleLowerCase("es");

/** Vacío = null; coma o punto decimal; NaN si no es un número de 0 en adelante. */
function numero(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
}

/** `otros`: nombres de los demás productos de Barra (sin el que se edita). */
export function validarProducto(f: ProductoForm, otros: string[]): { ok: true; value: Valor } | { ok: false; error: string } {
  const name = f.name.trim();
  if (!name) return { ok: false, error: "Escribe el nombre." };
  if (name.length > 80) return { ok: false, error: "El nombre es muy largo (máximo 80 letras)." };
  if (!f.section) return { ok: false, error: "Elige la sección." };
  if (!f.unit) return { ok: false, error: "Elige la unidad." };
  const min_qty = numero(f.min);
  const max_qty = numero(f.max);
  if (Number.isNaN(min_qty) || Number.isNaN(max_qty)) return { ok: false, error: "Mínimo y máximo deben ser números de 0 en adelante." };
  if (min_qty !== null && max_qty !== null && min_qty > max_qty) return { ok: false, error: "El mínimo no puede ser mayor que el máximo." };
  if (otros.some((o) => clave(o) === clave(name))) return { ok: false, error: "Ya existe en Barra." };
  return { ok: true, value: { name, section: f.section, unit: f.unit, min_qty, max_qty } };
}

/** Secciones de licores en orden de aparición; los vinos tienen su propia pantalla. */
export function seccionesBarra(products: { section: string }[]): string[] {
  return [...new Set(products.map((p) => p.section))].filter((s) => !clave(s).startsWith("vino"));
}
