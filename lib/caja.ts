import { diaLaboral } from "./reglas/asistencia";
import { round2 } from "./reglas/dinero";

export const CATEGORIAS_OMISION = [
  "Proveedores de cocina",
  "Proveedores de barra",
  "Personal",
  "Gastos fijos",
  "Recursos humanos",
  "Digitales",
  "Marketing",
  "Otros",
];

export type Corte = {
  id: string;
  day: string;
  cash: number;
  cash_tips: number;
  debit: number;
  credit: number;
  /** Propina con tarjeta, como sale en el Corte X: "Propina por forma de pago". */
  credit_tips: number;
  debit_tips: number;
  /** Parte de bebidas de la venta, con IVA; null = no se separó. */
  bebidas: number | null;
  nota: string | null;
  foto: string;
  estado: "pendiente" | "aprobado" | "rechazado";
  motivo: string | null;
  subido_por: string | null;
  subido_at: string;
};

export type Gasto = {
  id: string;
  day: string;
  monto: number;
  concepto: string;
  categoria: string | null;
  origen: "dueno" | "tarjeta";
  foto: string | null;
  creado_por: string | null;
  created_at: string;
};

export const montoValido = (texto: string) => /^\d+(\.\d{1,2})?$/.test(texto);

export const diaPorOmision = (ahora: number, tz: string) => diaLaboral(ahora, tz);

/** Hoy y los 7 anteriores, del más nuevo al más viejo (fechas UTC YYYY-MM-DD). */
export function diasPermitidos(hoy: string): string[] {
  const t = Date.parse(`${hoy}T00:00:00Z`);
  return Array.from({ length: 8 }, (_, i) => new Date(t - i * 864e5).toISOString().slice(0, 10));
}

/** " · pendiente" / " · aprobado" / " · rechazado" si el día tiene corte; "" si no. */
export const sufijoEstado = (day: string, cortes: Corte[]) => {
  const c = cortes.find((x) => x.day === day);
  return c ? ` · ${c.estado}` : "";
};

export function resumenGastos(gastos: Gasto[]) {
  const porCat = new Map<string, Gasto[]>();
  const vales: Gasto[] = [];
  for (const g of gastos) {
    if (g.categoria) porCat.set(g.categoria, [...(porCat.get(g.categoria) ?? []), g]);
    else vales.push(g);
  }
  const suma = (l: Gasto[]) => round2(l.reduce((s, g) => s + g.monto, 0));
  const idx = (c: string) => {
    const i = CATEGORIAS_OMISION.indexOf(c);
    return i < 0 ? CATEGORIAS_OMISION.length : i;
  };
  const categorias = [...porCat.entries()]
    .sort((a, b) => idx(a[0]) - idx(b[0]))
    .map(([categoria, gs]) => ({ categoria, total: suma(gs), gastos: gs }));
  return { categorias, vales: { total: suma(vales), gastos: vales }, total: suma(gastos) };
}

export const rutaCaja = (rid: string, tipo: "cortes" | "gastos", day: string) =>
  `${rid}/${tipo}/${day}/${crypto.randomUUID()}.jpg`;
