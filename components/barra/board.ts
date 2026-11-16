import { isLow, stock, suggestedOrder } from "@/lib/reglas/barra";
import type { OrderStatus } from "@/lib/reglas/pedido";

/** Texto del renglon dorado segun en que va el pedido: las mismas palabras que la leyenda del Pedido. */
export const ORDER_TEXT: Record<OrderStatus, string> = {
  pendiente: "En el pedido, falta pedir",
  pedido: "En camino",
  recibido: "Llegó, falta contar",
};

export type Count = { bottles: number; points: number };
export type BarProduct = {
  id: string;
  section: string;
  name: string;
  unit: string;
  purchase_unit: string | null;
  units_per_purchase: number;
  min_qty: number | null;
  max_qty: number | null;
  sort: number;
  count: Count | null;
  /** Fecha del ultimo conteo (YYYY-MM-DD), o null sin conteo. */
  counted_on: string | null;
};

/** Existencia, alerta y cantidad sugerida de un producto; null si nunca se ha contado. */
export function status(p: BarProduct, c: Count | null) {
  if (!c) return null;
  const s = stock(c.bottles, c.points);
  return { s, low: isLow(s, p.min_qty, p.max_qty), suggested: suggestedOrder(s, p.min_qty, p.max_qty, p.units_per_purchase) };
}

export type Tone = "down" | "ref" | "ok";

/** Semaforo: null sin conteo o sin minimo; bajo y fuera del pedido, bajo y ya en el pedido, o arriba del minimo. */
export function tone(p: BarProduct, c: Count | null, inOrder: boolean): Tone | null {
  const st = status(p, c);
  if (!st || p.min_qty === null) return null;
  return st.low ? (inOrder ? "ref" : "down") : "ok";
}

export type Addable = { p: BarProduct; qty: number };

export function summarize(
  products: BarProduct[],
  counts: Map<string, Count | null>,
  inOrder: ReadonlySet<string> | ReadonlyMap<string, OrderStatus>,
  countedOn: Map<string, string>,
  week: string,
) {
  const r = { down: 0, ref: 0, ok: 0, counted: 0, total: products.length, addable: [] as Addable[] };
  for (const p of products) {
    const c = counts.get(p.id) ?? null;
    const t = tone(p, c, inOrder.has(p.id));
    if (t) r[t]++;
    if ((countedOn.get(p.id) ?? "") >= week) r.counted++;
    const qty = t === "down" ? (status(p, c)?.suggested ?? 0) : 0;
    if (qty > 0) r.addable.push({ p, qty });
  }
  return r;
}
