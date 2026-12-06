import type { SupabaseClient } from "@supabase/supabase-js";
import type { OrderStatus } from "@/lib/reglas/pedido";
import type { Database } from "@/lib/supabase/types";
import { cantidadValida } from "./lista-pdf";
import { ITEM_SELECT, toItem, type Item } from "./types";

export type NewRow = { product_id: string; qty: number; unit: string; status: OrderStatus; from_week: string | null };

/** Quita lo que ya esta en el pedido y los repetidos dentro de `rows` (order_items no tiene unique(order_id, product_id)). */
export function onlyNew(rows: NewRow[], existing: Set<string>): NewRow[] {
  const seen = new Set(existing);
  return rows.filter((r) => !seen.has(r.product_id) && !!seen.add(r.product_id));
}

/** Lo que alguien escribe al corregir un renglón ya guardado. null = no vale: la cantidad no pasa `cantidadValida` o la unidad no tiene de 1 a 30 letras. */
export function edicion(cantidad: string, unidad: string): { qty: number; unit: string } | null {
  const qty = cantidadValida(cantidad.trim().replace(",", ".")); // el teclado en español pone coma
  const unit = unidad.trim();
  return qty !== null && unit.length >= 1 && unit.length <= 30 ? { qty, unit } : null;
}

/** Id del pedido de la semana `week`; lo crea si no existe. `null` = error. */
export async function ensureOrder(db: SupabaseClient<Database>, restaurantId: string, week: string): Promise<string | null> {
  const made = await db.from("orders").insert({ restaurant_id: restaurantId, week_start: week }).select("id").single();
  if (made.data) return made.data.id;
  if (made.error?.code !== "23505") return null;
  // Otra persona la creo al mismo tiempo: se usa la existente.
  const found = await db.from("orders").select("id").eq("restaurant_id", restaurantId).eq("week_start", week).single();
  return found.data?.id ?? null;
}

/** Agrega al pedido solo los productos que aun no estan; regresa los nuevos. `null` = error. */
export async function addToOrder(db: SupabaseClient<Database>, restaurantId: string, orderId: string, rows: NewRow[]): Promise<Item[] | null> {
  const there = await db.from("order_items").select("product_id").eq("order_id", orderId);
  if (!there.data) return null;
  const fresh = onlyNew(rows, new Set(there.data.map((r) => r.product_id)));
  if (!fresh.length) return [];
  const { data, error } = await db
    .from("order_items")
    .insert(fresh.map((r) => ({ ...r, restaurant_id: restaurantId, order_id: orderId })))
    .select(ITEM_SELECT);
  return error || !data ? null : data.map(toItem);
}
