import { money } from "@/lib/format";

export type OrderLine = { name: string; winery: string | null; color: string | null; qty: number; cost: number };

export const COLORS = [
  { key: "blanco", label: "Blancos" },
  { key: "rosado", label: "Rosados" },
  { key: "tinto", label: "Tintos" },
  { key: "espumoso", label: "Espumosos" },
  { key: "naranja", label: "Naranjos" }, // existen en el seed aunque la lista pedida no los nombra
] as const;

const longDate = new Intl.DateTimeFormat("es-MX", { dateStyle: "full", timeZone: "UTC" });

/** Texto para WhatsApp: subtotal por color, nunca total general. */
export function orderText(supplier: string, iso: string, lines: OrderLine[]): string {
  const head = `Pedido de vinos – ${supplier} – ${longDate.format(new Date(`${iso}T00:00:00Z`))}`;
  const blocks = COLORS.map(({ key, label }) => {
    const rows = lines.filter((l) => l.color === key);
    if (!rows.length) return null;
    const body = rows.map((l) => `• ${l.name} (${l.winery ?? "—"}) — ${l.qty} × ${money(l.cost)} = ${money(l.qty * l.cost)}`);
    const sub = rows.reduce((s, l) => s + l.qty * l.cost, 0);
    return [label.toUpperCase(), ...body, `Subtotal ${label.toLowerCase()}: ${money(sub)}`].join("\n");
  }).filter(Boolean);
  return [head, ...blocks].join("\n\n");
}
