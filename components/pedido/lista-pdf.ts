import type { FilaBarra } from "@/lib/ia/gemini"; // solo tipo: el modulo es de servidor
import type { Product } from "./types";

export type PdfItem = { str: string; x: number; y: number; w: number };
export type Row = { section: string | null; name: string; qtyText: string };
export type Match = { row: Row; product: Product | null; qty: number; unit: string; unsure: boolean };

/** Parecido minimo (Dice) para dar un renglon por encontrado. */
const MIN_SCORE = 0.7;

export function toPdfItems(items: { str: string; transform: number[]; width: number }[]): PdfItem[] {
  return items.filter((i) => i.str !== "").map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width }));
}

/** Pega los pedazos de una linea: sin espacio si el hueco es menor a 1 pt (ligaduras), con espacio si no. */
function join(items: PdfItem[]): string {
  let out = "";
  items.forEach((it, i) => {
    const p = items[i - 1];
    out += (p && it.x - (p.x + p.w) >= 1 ? " " : "") + it.str;
  });
  return out.replace(/\s+/g, " ").trim();
}

export function parseLista(pages: PdfItem[][]): Row[] | null {
  let colP: number | null = null;
  let colQ = 0;
  let section: string | null = null;
  const rows: Row[] = [];
  for (const page of pages) {
    // Lineas por y (tolerancia 2), de arriba a abajo.
    const lines: { y: number; items: PdfItem[] }[] = [];
    for (const it of [...page].filter((i) => i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) {
      const l = lines.find((l) => Math.abs(l.y - it.y) <= 2);
      if (l) l.items.push(it);
      else lines.push({ y: it.y, items: [it] });
    }
    let prev: { y: number; row: Row } | null = null;
    lines.forEach((l, i) => {
      l.items.sort((a, b) => a.x - b.x);
      const texts = l.items.map((t) => t.str.trim());
      if (texts.includes("PRODUCTO") && texts.includes("CANTIDAD")) {
        colP = l.items[texts.indexOf("PRODUCTO")].x;
        colQ = l.items[texts.indexOf("CANTIDAD")].x;
        const before = lines[i - 1]?.items;
        if (before && before[0].x < colP - 2) {
          const t = join(before);
          section = t.endsWith(":") ? null : t;
        }
        prev = null;
        return;
      }
      if (colP === null || l.items[0].x < colP - 2) {
        prev = null;
        return;
      }
      const name = join(l.items.filter((t) => t.x < colQ - 2));
      const qtyText = join(l.items.filter((t) => t.x >= colQ - 2));
      if (!qtyText && prev && prev.y - l.y < 16) {
        prev.row.name = `${prev.row.name} ${name}`;
        prev.y = l.y;
        return;
      }
      const row = { section, name, qtyText };
      rows.push(row);
      prev = { y: l.y, row };
    });
  }
  return colP === null ? null : rows.filter((r) => r.qtyText && r.qtyText !== "-");
}

const UNITS: Record<string, string> = { g: "g", l: "L", gr: "g", lt: "L", lts: "L", kgs: "kg" };

export function parseQty(text: string): { qty: number; unit: string | null; unsure: boolean } {
  const m = text.trim().match(/^(?:(\d+)\s+(\d+)\/(\d+)|(\d+)\/(\d+)|(\d+(?:[.,]\d+)?))\s*(.*)$/);
  if (!m) return { qty: 1, unit: null, unsure: true };
  const qty = m[1] ? +m[1] + +m[2] / +m[3] : m[4] ? +m[4] / +m[5] : Number(m[6].replace(",", "."));
  const u = m[7].trim().toLowerCase();
  return { qty, unit: UNITS[u] ?? (u.length < 2 ? null : u), unsure: false };
}

const norm = (s: string) =>
  s.toLowerCase().replace(/×/g, "x").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) m.set(s.slice(i, i + 2), (m.get(s.slice(i, i + 2)) ?? 0) + 1);
  return m;
}

function dice(a: Map<string, number>, b: Map<string, number>): number {
  let common = 0;
  let total = 0;
  a.forEach((n, k) => {
    common += Math.min(n, b.get(k) ?? 0);
    total += n;
  });
  b.forEach((n) => (total += n));
  return total ? (2 * common) / total : 0;
}

const digits = (s: string) => s.replace(/\D/g, ""); // "1 2 3" = "1-2-3"; "1 L" != "1/2 L"
const words = (s: string) => s.split(" ").filter((w) => w.length >= 3 && !/\d/.test(w));

/** Elegible: mismos numeros y cada palabra del nombre con menos palabras tiene una parecida en el otro. */
function compatible(a: string, b: string): boolean {
  if (digits(a) !== digits(b)) return false;
  const [wa, wb] = [words(a), words(b)];
  const [few, many] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  return few.every((w) => many.some((v) => v.startsWith(w) || w.startsWith(v) || dice(bigrams(w), bigrams(v)) >= 0.6));
}

/** Misma seccion si una normalizada empieza con la otra ("lacteos" y "lacteos y charcuteria"). */
function sameSection(a: string | null, b: string | null): boolean {
  const x = norm(a ?? "");
  const y = norm(b ?? "");
  return !!x && !!y && (x.startsWith(y) || y.startsWith(x));
}

export function matchRows(rows: Row[], catalog: Product[]): Match[] {
  const names = catalog.map((p) => norm(p.name));
  const grams = names.map(bigrams);
  const cands: { r: number; p: number; score: number; same: boolean }[] = [];
  rows.forEach((row, r) => {
    const rn = norm(row.name);
    const g = bigrams(rn);
    catalog.forEach((p, i) => {
      const score = dice(g, grams[i]);
      if (score >= MIN_SCORE && compatible(rn, names[i])) cands.push({ r, p: i, score, same: sameSection(row.section, p.section) });
    });
  });
  cands.sort((a, b) => b.score - a.score || +b.same - +a.same);
  const found = new Map<number, Product>();
  const used = new Set<number>();
  for (const c of cands) {
    if (found.has(c.r) || used.has(c.p)) continue;
    found.set(c.r, catalog[c.p]);
    used.add(c.p);
  }
  return rows.map((row, r) => {
    const product = found.get(r) ?? null;
    const q = parseQty(row.qtyText);
    return { row, product, qty: q.qty, unit: q.unit ?? product?.unit ?? "", unsure: q.unsure };
  });
}

const UNIDAD_ALIAS: Record<string, string> = { k: "kg", kgs: "kg", gr: "g", grs: "g", pza: "pz", pzas: "pz", bts: "bt", cajas: "caja" };

/** Unidad escrita en el PDF, normalizada. */
function normUnidad(u: string | null | undefined): string {
  const x = (u ?? "").trim().toLowerCase();
  return UNIDAD_ALIAS[x] ?? UNITS[x] ?? x;
}

/** La cantidad que alguien escribe al revisar el pedido leído: mayor que 0, hasta 2 decimales y sin pasar del tope de la base. null = no vale. */
export function cantidadValida(texto: string): number | null {
  const t = texto.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && n <= 99_999 ? n : null;
}

/** Convierte lo que leyo la IA en el mismo formato que matchRows: un producto por fila y una fila por producto. Sin producto_catalogo exacto, cae al emparejador y queda dudoso. La unidad es la del catalogo; si la escrita en el PDF es otra, gana la del PDF y sale dudosa. */
export function filasDesdeIA(filas: FilaBarra[], catalog: Product[]): Match[] {
  const used = new Set<string>();
  const hechas = filas
    .filter((f) => f.cantidad > 0)
    .map((f) => {
      const row: Row = { section: f.seccion || null, name: f.producto, qtyText: `${f.cantidad} ${f.unidad}`.trim() };
      const exact = catalog.find((p) => p.name === f.producto_catalogo && !used.has(p.id));
      if (exact) used.add(exact.id);
      return { f, row, exact };
    });
  const resto = hechas.filter((h) => !h.exact);
  const matched = matchRows(resto.map((h) => h.row), catalog.filter((p) => !used.has(p.id)));
  return hechas.map((h) => {
    const product = h.exact ?? matched[resto.indexOf(h)].product;
    const u = normUnidad(h.f.unidad);
    const distinta = !!u && !!product?.unit && u !== normUnidad(product.unit);
    return { row: h.row, product, qty: h.f.cantidad, unit: distinta ? u : product?.unit || u, unsure: !h.exact || distinta };
  });
}
