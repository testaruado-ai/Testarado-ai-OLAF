export type OrderStatus = "pendiente" | "pedido" | "recibido";

const NEXT: Record<OrderStatus, OrderStatus> = { pendiente: "pedido", pedido: "recibido", recibido: "pendiente" };
export const nextStatus = (s: OrderStatus): OrderStatus => NEXT[s];

export function progress(items: { status: OrderStatus }[]) {
  const total = items.length;
  const pedido = items.filter((i) => i.status === "pedido").length;
  const recibido = items.filter((i) => i.status === "recibido").length;
  return { total, pedido, recibido, pct: total === 0 ? 0 : Math.round((recibido / total) * 100) };
}

type Item = {
  name: string;
  qty: string;
  unit: string;
  section: string;
  supplierId: string | null;
  supplier: string | null;
};
const NONE = "Sin proveedor";

export function pendingBySupplier(
  title: string,
  items: Item[],
): { supplierId: string | null; supplier: string; text: string; count: number }[] {
  const bySupplier = new Map<string | null, { supplier: string; sections: Map<string, Item[]>; count: number }>();
  for (const it of items) {
    const g = bySupplier.get(it.supplierId) ?? { supplier: it.supplier || NONE, sections: new Map<string, Item[]>(), count: 0 };
    g.sections.set(it.section, [...(g.sections.get(it.section) ?? []), it]);
    g.count++;
    bySupplier.set(it.supplierId, g);
  }
  const groups = [...bySupplier].sort(
    ([ia, a], [ib, b]) => Number(ia === null) - Number(ib === null) || a.supplier.localeCompare(b.supplier, "es"),
  );
  return groups.map(([supplierId, { supplier, sections, count }]) => {
    const blocks = [...sections].map(
      ([section, its]) =>
        `${section.toUpperCase()}\n` + its.map((i) => `• ${i.name} — ${`${i.qty} ${i.unit}`.trim()}`).join("\n"),
    );
    return { supplierId, supplier, text: `${title}\nProveedor: ${supplier}\n\n${blocks.join("\n\n")}`, count };
  });
}

export function waLink(phone: string | null, text: string): string | null {
  const d = (phone ?? "").replace(/\D/g, "");
  if (!d) return null;
  return `https://wa.me/${d.length === 10 ? "52" + d : d}?text=${encodeURIComponent(text)}`;
}

export const HIST_WEEKS = 8;
export const MIN_WEEKS = 4;
export const MIN_WEEKS_OUTLIER = 3;

export type HistRow = {
  week: string;
  product_id: string;
  area: "cocina" | "limpieza" | "barra";
  qty: number;
  unit: string;
  from_week: string | null;
};
export type Stat = { area: HistRow["area"]; unit: string; normal: number; weeks: number; freq: number };

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function learn(rows: HistRow[]) {
  const weeksByArea: Record<HistRow["area"], number> = { cocina: 0, limpieza: 0, barra: 0 };
  const areaWeeks: Record<HistRow["area"], Set<string>> = { cocina: new Set(), limpieza: new Set(), barra: new Set() };
  const byProduct = new Map<string, HistRow[]>();
  for (const r of rows) {
    if (r.from_week) continue;
    areaWeeks[r.area].add(r.week);
    byProduct.set(r.product_id, [...(byProduct.get(r.product_id) ?? []), r]);
  }
  for (const a of Object.keys(areaWeeks) as HistRow["area"][]) weeksByArea[a] = areaWeeks[a].size;

  const stats = new Map<string, Stat>();
  for (const [id, rs] of byProduct) {
    const perUnit = new Map<string, HistRow[]>();
    for (const r of rs) perUnit.set(r.unit, [...(perUnit.get(r.unit) ?? []), r]);
    const last = (g: HistRow[]) => g.reduce((m, r) => (r.week > m ? r.week : m), "");
    const [unit, g] = [...perUnit].sort(([, a], [, b]) => b.length - a.length || last(b).localeCompare(last(a)))[0];
    const area = rs[0].area;
    const weeks = new Set(g.map((r) => r.week)).size;
    stats.set(id, { area, unit, normal: median(g.map((r) => r.qty)), weeks, freq: weeks / weeksByArea[area] });
  }
  return { weeksByArea, stats };
}

export function outliers(rows: { product_id: string; qty: number; unit: string }[], stats: Map<string, Stat>) {
  return rows.flatMap((r) => {
    const s = stats.get(r.product_id);
    if (!s || s.weeks < MIN_WEEKS_OUTLIER || s.unit !== r.unit) return [];
    return r.qty >= 3 * s.normal || r.qty <= s.normal / 3 ? [{ product_id: r.product_id, qty: r.qty, normal: s.normal }] : [];
  });
}

function missing(
  minFreq: number,
  area: HistRow["area"],
  weeksByArea: Record<HistRow["area"], number>,
  stats: Map<string, Stat>,
  present: Set<string>,
) {
  if (weeksByArea[area] < MIN_WEEKS) return [];
  return [...stats]
    .filter(([id, s]) => s.area === area && s.freq >= minFreq && !present.has(id))
    .map(([id, s]) => ({ product_id: id, qty: s.normal, unit: s.unit }));
}

export const forgotten = (...a: [HistRow["area"], Record<HistRow["area"], number>, Map<string, Stat>, Set<string>]) =>
  missing(0.75, ...a);
export const suggest = (...a: [HistRow["area"], Record<HistRow["area"], number>, Map<string, Stat>, Set<string>]) =>
  missing(0.5, ...a);

export function notArrived<T extends { product_id: string; area: string; status: OrderStatus }>(
  prev: T[],
  current: { product_id: string }[],
  area: string,
): T[] {
  const now = new Set(current.map((c) => c.product_id));
  return prev.filter((p) => p.area === area && p.status !== "recibido" && !now.has(p.product_id));
}
