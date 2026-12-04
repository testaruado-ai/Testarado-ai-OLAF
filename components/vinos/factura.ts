import type { LineaFactura } from "@/lib/ia/tipos";
import type { Wine } from "./types";

export type Renglon = LineaFactura & { incluir: boolean; existente: Wine | null; hecho?: boolean };

// Sin acentos, en minúsculas y con la puntuación como espacio: "D'ABRUZZO" y "D ABRUZZO" son lo mismo.
export const normalizar = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// La bodega se escribe de varias formas ("Roncade", "Castello di Roncade"): es la misma si una contiene a la otra en palabras completas.
const mismaBodega = (a: string, b: string) => ` ${a} `.includes(` ${b} `) || ` ${b} `.includes(` ${a} `);

export function emparejar(lineas: LineaFactura[], vinos: Wine[]): Renglon[] {
  return lineas.map((l) => {
    const n = normalizar(l.nombre);
    const b = (l.bodega && normalizar(l.bodega)) || null;
    // El nombre del existente debe ser el leído o su inicio en palabras completas ("amarone" ~ "amarone della valpolicella"); gana el más largo.
    const existente =
      vinos
        .filter((v) => {
          const e = normalizar(v.name);
          return e && (n === e || n.startsWith(e + " ")) && (b === null || !v.winery || mismaBodega(normalizar(v.winery), b));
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

/** Renglones por guardar (incluidos, listos, sin guardar), juntando el mismo vino: suma cantidades, gana el último costo mayor que 0. `idx` = posiciones originales. */
export function agrupar(rs: Renglon[]): { r: Renglon; idx: number[] }[] {
  const grupos = new Map<string, { r: Renglon; idx: number[] }>();
  rs.forEach((r, i) => {
    if (!r.incluir || r.hecho || !listo(r)) return;
    const k = r.existente ? `e:${r.existente.id}` : `n:${normalizar(r.nombre)}|${normalizar(r.bodega ?? "")}`;
    const g = grupos.get(k);
    if (!g) grupos.set(k, { r: { ...r }, idx: [i] });
    else {
      g.r.cantidad! += r.cantidad!;
      if (r.costo! > 0) g.r.costo = r.costo; // un renglón en $0 (bonificación) no borra el costo
      g.idx.push(i);
    }
  });
  return [...grupos.values()];
}

/**
 * Reparte lo que trae la factura entre los renglones abiertos del pedido de ese vino (del más viejo al más nuevo).
 * Un renglón se da por recibido solo si alcanza completo; lo que sobra (`resto`) se suma directo al inventario.
 * Así la factura y "Recibir" no cuentan dos veces la misma entrega.
 */
export function repartir(cantidad: number, abiertos: { id: string; qty: number }[]): { recibir: string[]; resto: number } {
  const recibir: string[] = [];
  let resto = cantidad;
  for (const l of abiertos)
    if (l.qty <= resto) {
      recibir.push(l.id);
      resto -= l.qty;
    }
  return { recibir, resto };
}

/** Texto del toast al guardar; `r` = renglones del pedido que la factura dio por recibidos. */
export const resumen = (n: number, m: number, r = 0) =>
  `${n === 1 ? "Se agregó 1 vino" : `Se agregaron ${n} vinos`} y ${m === 1 ? "se actualizó 1" : `se actualizaron ${m}`}.` +
  (r === 0 ? "" : r === 1 ? " 1 renglón del pedido quedó recibido." : ` ${r} renglones del pedido quedaron recibidos.`);
