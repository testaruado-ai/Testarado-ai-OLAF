import { money } from "@/lib/format";
import { bottlePrice, priceMismatch } from "@/lib/reglas/vino";
import { COLORS } from "./order-text";
import type { Wine } from "./types";

export function prices(w: Wine, step: number) {
  const formula = w.cost != null ? bottlePrice(w.cost, step) : null;
  return {
    formula,
    menu: w.bottle_price_override ?? formula,
    mismatch: w.cost != null && priceMismatch(w.cost, w.bottle_price_override, step),
  };
}

/** Para buscar sin acentos ni mayusculas ("nere" encuentra "Nerè"). */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("es");

export type WineTone = "down" | "ref" | "ok";

/** Fuera de carta no cuenta; sin botellas gana sobre precio distinto. */
export function wineTone(w: Wine, step: number): WineTone | null {
  if (!w.on_list) return null;
  if (w.stock <= 0) return "down";
  return prices(w, step).mismatch ? "ref" : "ok";
}

export function summarizeWines(wines: Wine[], step: number) {
  const s = { down: 0, ref: 0, ok: 0 };
  for (const w of wines) {
    const t = wineTone(w, step);
    if (t) s[t]++;
  }
  return s;
}

/** Texto de la carta para el punto de venta: solo vinos en carta, por color. */
export function menuText(wines: Wine[], step: number): string {
  return COLORS.map(({ key, label }) => {
    const rows = wines.filter((w) => w.on_list && w.color === key);
    if (!rows.length) return null;
    const body = rows.map((w) => {
      const menu = prices(w, step).menu;
      const glass = w.glass_price != null ? ` · copa ${money(w.glass_price)}` : "";
      return `${w.name} — ${w.winery ?? "—"} — ${menu != null ? money(menu) : "sin precio"}${glass}`;
    });
    return [label.toUpperCase(), ...body].join("\n");
  })
    .filter(Boolean)
    .join("\n\n");
}

/** Datos nuevos del servidor, salvo el stock de los vinos con guardado pendiente: ese conserva el valor local. */
export function mergeServer<W extends { id: string; stock: number }>(server: W[], local: W[], pending: ReadonlySet<string>): W[] {
  const byId = new Map(local.map((w) => [w.id, w]));
  return server.map((w) => (pending.has(w.id) && byId.has(w.id) ? { ...w, stock: byId.get(w.id)!.stock } : w));
}
