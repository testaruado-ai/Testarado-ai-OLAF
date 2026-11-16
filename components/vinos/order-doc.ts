import { COLORS, type OrderLine } from "./order-text";
import type { Wine } from "./types";

export type DocLine = OrderLine & { detail: string | null };
export type DocSection = { key: string; label: string; rows: DocLine[]; bottles: number; subtotal: number };
export type OrderState = "en_camino" | "parcial" | "recibido";

/** "Veneto DOC · 12.5% · 2025": solo las partes que existen. */
export function wineDetail(w: { denomination: string | null; abv: number | null; vintage: number | null }): string | null {
  const parts = [w.denomination, w.abv === null ? null : `${w.abv}%`, w.vintage === null ? null : String(w.vintage)].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/** Secciones en orden de COLORS y "Otros" al final: ningun vino se pierde. Subtotal por color, nunca total general. */
export function orderSections(lines: DocLine[]): DocSection[] {
  const known = COLORS.map((c) => c.key as string);
  const groups = [
    ...COLORS.map((c) => ({ key: c.key as string, label: c.label as string, rows: lines.filter((l) => l.color === c.key) })),
    { key: "otros", label: "Otros", rows: lines.filter((l) => l.color === null || !known.includes(l.color)) },
  ];
  return groups
    .filter((g) => g.rows.length)
    .map((g) => ({
      ...g,
      bottles: g.rows.reduce((s, l) => s + l.qty, 0),
      subtotal: g.rows.reduce((s, l) => s + l.qty * l.cost, 0),
    }));
}

/** "Café & Vino" → "CafeVino": sin acentos, espacios ni simbolos, para nombres de archivo. */
export const fileSlug = (name: string) => name.normalize("NFD").replace(/[^A-Za-z0-9]/g, "");

/** Pedido_Vino_TerraMondo_2026-11-15.pdf */
export function pdfFileName(supplier: string, iso: string): string {
  return `Pedido_Vino_${fileSlug(supplier)}_${iso}.pdf`;
}

export function orderState(lines: { received_at: string | null }[]): OrderState {
  const got = lines.filter((l) => l.received_at !== null).length;
  return got === 0 ? "en_camino" : got === lines.length ? "recibido" : "parcial";
}

export type SavedOrder = {
  id: string;
  supplier_id: string | null;
  ordered_on: string;
  lines: { id: string; wine_id: string; qty: number; unit_cost: number; received_at: string | null }[];
};

/** Renglones de un pedido guardado para el PDF: vino por id, precio del renglon; si el vino ya no existe, se conserva como "Vino eliminado". */
export function savedOrderLines(order: SavedOrder, wines: (Wine & { id: string })[]): DocLine[] {
  const byId = new Map(wines.map((w) => [w.id, w]));
  return order.lines.map((l) => {
    const w = byId.get(l.wine_id);
    return {
      name: w?.name ?? "Vino eliminado",
      winery: w?.winery ?? null,
      color: w?.color ?? null,
      qty: l.qty,
      cost: l.unit_cost,
      detail: w ? wineDetail(w) : null,
    };
  });
}

/** Vino en carta sin existencias. */
export const noBottles = (w: { on_list: boolean; stock: number }) => w.on_list && w.stock <= 0;

const longDate = new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeZone: "UTC" });
/** "15 de noviembre de 2026" */
export const longDateEs = (iso: string) => longDate.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
