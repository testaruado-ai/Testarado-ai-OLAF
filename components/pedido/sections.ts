import { progress } from "@/lib/reglas/pedido";
import type { Item } from "./types";

export type SectionGroup = { section: string; items: Item[]; pendientes: number; pedidos: number; recibidos: number; pct: number };

/** Agrupa por sección en orden de aparición según sort y luego nombre. */
export function groupSections(items: Item[]): SectionGroup[] {
  const by = new Map<string, Item[]>();
  for (const i of [...items].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, "es"))) {
    by.set(i.section, [...(by.get(i.section) ?? []), i]);
  }
  return [...by].map(([section, rows]) => {
    const p = progress(rows);
    return { section, items: rows, pendientes: p.total - p.pedido - p.recibido, pedidos: p.pedido, recibidos: p.recibido, pct: p.pct };
  });
}
