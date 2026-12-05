// Sin server-only: se prueba y se puede importar desde cualquier lado.
import { round2 } from "@/lib/reglas/dinero";
import type { FacturaLeida, LineaFactura, Reserva } from "./tipos";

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

const positivo = (x: unknown) => {
  const n = numero(x);
  return n !== null && n > 0 ? n : null;
};
// A milésimas: la factura imprime el IEPS ya redondeado a centavos.
const tasa = (parte: number, base: number) => Math.round((parte / base) * 1000) / 1000;
// IEPS del vino: 26.5 % hasta 14° y 30 % hasta 20°. Con otra tasa el dato del renglón viene mal leído (el IEPS de todas
// sus botellas, o el porcentaje en vez de pesos) y va la del pie. El 53 % de los destilados no entra: 2 botellas al
// 26.5 % dan justo 0.53 y no se distinguirían.
const TASAS_IEPS = [0.265, 0.3];

/**
 * El costo de Andrés es lo que paga por botella (su catálogo trae $690.00, no los $470.22 de "valor unitario"): al valor
 * del renglón se le suma su IEPS y, si la factura cobra el IVA aparte, el 16 %. La cuenta va aquí y no en la IA.
 * `pie`: subtotal, ieps e iva del pie de la factura; null o ausente = no vienen aparte.
 * shortcut: no conoce descuentos (el costo saldría más caro que lo pagado) y, sin IEPS por renglón, reparte el del pie por
 * valor (con vinos de distinta graduación no es exacto). Cambiar si un proveedor factura así.
 */
export function normalizarFactura(filas: unknown[], pie: { subtotal?: unknown; ieps?: unknown; iva?: unknown } = {}): LineaFactura[] {
  const lineas = filas.filter(esFila);
  const suma = lineas.reduce((s, f) => s + (positivo(f.costo) ?? 0) * (positivo(f.cantidad) ?? 0), 0);
  const iepsPie = positivo(pie.ieps);
  // La tasa del pie tiene dos bases posibles y cada una falla distinto: el subtotal impreso puede traer flete, y la suma de
  // los vinos se descuadra si la IA lee mal una cantidad (5 dic, foto de lado: los 8 costos salieron 4 % arriba). Gana la
  // primera que dé una tasa que existe; con vinos de distinta graduación ninguna lo es y queda la de la suma.
  const tasasPie = [suma, positivo(pie.subtotal)].flatMap((b) => (b && iepsPie && iepsPie <= b ? [tasa(iepsPie, b)] : []));
  const iepsComun = tasasPie.find((t) => [...TASAS_IEPS, 0.53].includes(t)) ?? tasasPie[0] ?? 0;
  // Un renglón con IEPS ya dice que la factura cobra los impuestos aparte, aunque la foto no traiga el pie.
  // shortcut: 16 % fijo, como el resto de la app; cambiar si hay sucursal en frontera (8 %).
  const iva = positivo(pie.iva) || lineas.some((f) => positivo(f.ieps)) ? 1.16 : 1;
  const costo = (f: Fila) => {
    const base = numero(f.costo);
    if (base === null || base <= 0) return base;
    const t = tasa(numero(f.ieps) ?? 0, base);
    const factor = (1 + (TASAS_IEPS.includes(t) ? t : iepsComun)) * iva;
    if (factor === 1) return base; // sin impuestos aparte, queda como viene
    const c = round2(base * factor);
    // El valor unitario viene redondeado a centavos: un precio de $850.00 saldría en $850.01 y subiría $5 el de carta.
    return Math.abs(c - Math.round(c)) < 0.015 ? Math.round(c) : c;
  };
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
        costo: costo(f),
      },
    ];
  });
}

// Hacia qué borde apunta la parte de arriba del texto -> cuánto girar la foto para enderezarla. Map y no objeto: la
// respuesta de la IA no debe poder caer en "toString" o "constructor".
const GIROS = new Map<unknown, 90 | 180 | 270>([["derecha", 270], ["abajo", 180], ["izquierda", 90]]);

/** La respuesta de la IA para una factura (ya con `lineas` comprobada como lista) lista para la pantalla. */
export function facturaLeida(r: Record<string, unknown>): FacturaLeida {
  return {
    lineas: normalizarFactura(r.lineas as unknown[], { subtotal: r.subtotal, ieps: r.ieps_total, iva: r.iva }),
    total: positivo(r.total),
    giro: GIROS.get(r.arriba) ?? 0,
  };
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
