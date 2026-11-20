import type { LineaFactura } from "@/lib/ia/tipos";
import type { Wine } from "./types";

export type Renglon = LineaFactura & { incluir: boolean; existente: Wine | null; hecho?: boolean };

export const normalizar = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

export function emparejar(lineas: LineaFactura[], vinos: Wine[]): Renglon[] {
  return lineas.map((l) => {
    const n = normalizar(l.nombre);
    const b = l.bodega ? normalizar(l.bodega) : null;
    // El nombre del existente debe ser el leído o su inicio en palabras completas ("amarone" ~ "amarone della valpolicella"); gana el más largo.
    const existente =
      vinos
        .filter((v) => {
          const e = normalizar(v.name);
          return e && (n === e || n.startsWith(e + " ")) && (b === null || !v.winery || normalizar(v.winery) === b);
        })
        .sort((x, y) => y.name.length - x.name.length)[0] ?? null;
    return { ...l, incluir: true, existente };
  });
}

export const listo = (r: Renglon) =>
  r.nombre.trim() !== "" &&
  Number.isInteger(r.cantidad) && // Number.isInteger descarta null e infinitos
  r.cantidad! > 0 &&
  Number.isFinite(r.costo) &&
  r.costo! >= 0;

/** Renglones por guardar (incluidos, listos, sin guardar), juntando el mismo vino: suma cantidades, gana el último costo. `idx` = posiciones originales. */
export function agrupar(rs: Renglon[]): { r: Renglon; idx: number[] }[] {
  const grupos = new Map<string, { r: Renglon; idx: number[] }>();
  rs.forEach((r, i) => {
    if (!r.incluir || r.hecho || !listo(r)) return;
    const k = r.existente ? `e:${r.existente.id}` : `n:${normalizar(r.nombre)}|${normalizar(r.bodega ?? "")}`;
    const g = grupos.get(k);
    if (!g) grupos.set(k, { r: { ...r }, idx: [i] });
    else {
      g.r.cantidad! += r.cantidad!;
      g.r.costo = r.costo;
      g.idx.push(i);
    }
  });
  return [...grupos.values()];
}

/** Texto del toast al guardar. */
export const resumen = (n: number, m: number) =>
  `${n === 1 ? "Se agregó 1 vino" : `Se agregaron ${n} vinos`} y ${m === 1 ? "se actualizó 1" : `se actualizaron ${m}`}.`;
