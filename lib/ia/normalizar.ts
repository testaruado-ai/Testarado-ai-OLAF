// Sin server-only: se prueba y se puede importar desde cualquier lado.
import type { LineaFactura, Reserva } from "./tipos";

type Fila = Record<string, unknown>;
const TIPOS = ["tinto", "blanco", "rosado", "naranja"] as const;

const esFila = (x: unknown): x is Fila => typeof x === "object" && x !== null;
const texto = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);
// Number(null) es 0 y Number("") es 0: se descartan antes para que no pasen por número.
const numero = (x: unknown) => (x == null || x === "" ? null : Number.isFinite(Number(x)) ? Number(x) : null);

// Una sola palabra con números ("CORDE9", "RIVE14") es la clave del producto del proveedor, no la bodega (4 dic: con ella
// como bodega, 7 vinos del catálogo no se reconocieron y nacieron duplicados).
const bodega = (x: unknown) => {
  const t = texto(x);
  return t && /^\S*\d\S*$/.test(t) ? null : t;
};

export function normalizarFactura(filas: unknown[]): LineaFactura[] {
  return filas.flatMap((f) => {
    const nombre = esFila(f) ? texto(f.nombre) : null;
    if (!esFila(f) || !nombre) return [];
    const tipo = typeof f.tipo === "string" ? f.tipo.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase() : "";
    return [
      {
        nombre,
        bodega: bodega(f.bodega),
        tipo: TIPOS.find((t) => t === tipo) ?? null,
        uva: texto(f.uva),
        cantidad: numero(f.cantidad),
        costo: numero(f.costo),
      },
    ];
  });
}

const entero = (v: unknown) => {
  const n = numero(v);
  return n !== null && Math.round(n) > 0 ? Math.round(n) : null;
};

export function normalizarReservas(filas: unknown[]): Reserva[] {
  return filas.flatMap((f) => {
    const nombre = esFila(f) ? texto(f.nombre) : null;
    if (!esFila(f) || !nombre) return [];
    return [{ hora: texto(f.hora), nombre, personas: entero(f.personas) }];
  });
}
