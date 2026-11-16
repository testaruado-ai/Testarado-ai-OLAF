export type OrderStatus = "pendiente" | "pedido" | "recibido";

const NEXT: Record<OrderStatus, OrderStatus> = { pendiente: "pedido", pedido: "recibido", recibido: "pendiente" };
export const nextStatus = (s: OrderStatus): OrderStatus => NEXT[s];

export function progress(items: { status: OrderStatus }[]) {
  const total = items.length;
  const pedido = items.filter((i) => i.status === "pedido").length;
  const recibido = items.filter((i) => i.status === "recibido").length;
  return { total, pedido, recibido, pct: total === 0 ? 0 : Math.round((recibido / total) * 100) };
}

type Item = { name: string; qty: string; unit: string; section: string; supplier: string | null };
const NONE = "Sin proveedor";

export function pendingBySupplier(title: string, items: Item[]): { supplier: string; text: string }[] {
  const bySupplier = new Map<string, Map<string, Item[]>>();
  for (const it of items) {
    const sup = it.supplier || NONE;
    const sections = bySupplier.get(sup) ?? new Map<string, Item[]>();
    sections.set(it.section, [...(sections.get(it.section) ?? []), it]);
    bySupplier.set(sup, sections);
  }
  const names = [...bySupplier.keys()].sort(
    (a, b) => Number(a === NONE) - Number(b === NONE) || a.localeCompare(b, "es"),
  );
  return names.map((supplier) => {
    const blocks = [...bySupplier.get(supplier)!].map(
      ([section, its]) =>
        `${section.toUpperCase()}\n` + its.map((i) => `• ${i.name} — ${`${i.qty} ${i.unit}`.trim()}`).join("\n"),
    );
    return { supplier, text: `${title}\nProveedor: ${supplier}\n\n${blocks.join("\n\n")}` };
  });
}
