import type { SupabaseClient } from "@supabase/supabase-js";
import type { Ctx } from "./tipos";

export const normalizar = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Una lectura falló: los proponer lo traducen a un mensaje, nunca a "no encontré". */
export class ErrorLectura extends Error {}
export const leer = <T extends { error?: unknown }>(r: T): T => {
  if (r.error) throw new ErrorLectura();
  return r;
};

const TABLA = { persona: "staff", producto: "products", proveedor: "suppliers", vino: "wines" } as const;

/** Busca por nombre: primero coincidencia exacta normalizada; si no hay, las que contienen el texto. */
export async function buscar(
  ctx: Ctx,
  tipo: keyof typeof TABLA,
  nombre: string,
): Promise<{ id: string; nombre: string }[]> {
  let q = (ctx.db as unknown as SupabaseClient).from(TABLA[tipo]).select("id, name").eq("restaurant_id", ctx.tenant.restaurant.id);
  if (tipo === "persona" || tipo === "producto") q = q.eq("active", true);
  const { data } = leer(await q);
  const todos = ((data ?? []) as { id: string; name: string }[]).map((r) => ({ id: r.id, nombre: r.name }));
  const n = normalizar(nombre);
  if (!n) return [];
  const exactos = todos.filter((r) => normalizar(r.nombre) === n);
  return exactos.length ? exactos : todos.filter((r) => normalizar(r.nombre).includes(n));
}
