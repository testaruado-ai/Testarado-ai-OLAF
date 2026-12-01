import { resumenGastos, type Gasto } from "@/lib/caja";
import { money, pct } from "@/lib/format";
import { round2 } from "@/lib/reglas/dinero";
import { pctChange, todayIso, weekDays } from "@/lib/reglas/semana";

/** Venta del día con IVA; bebidas = su parte de bebidas con IVA (null/ausente = no se separó). */
type Dia = { day: string; total: number; cerrado?: boolean; bebidas?: number | null };

export type Reporte = {
  venta: { total: number; previa: number; cambioPct: number | null; porDia: Dia[]; faltan: number };
  gastos: ReturnType<typeof resumenGastos>;
  nomina: { sueldos: number; propinas: number };
  /**
   * Porcentajes en 0..100 con 1 decimal; null sin venta. food/beverage/global van sobre la venta SIN IVA (nomina como los anillos, con IVA);
   * food y beverage salen null si `faltanBebidas` > 0 (días con venta sin separar bebidas).
   * utilidad y utilidadPct siguen sobre la venta con IVA (pregunta abierta para Andrés).
   */
  indicadores: { food: number | null; beverage: number | null; global: number | null; faltanBebidas: number; nomina: number | null; utilidad: number; utilidadPct: number | null };
};

const un = (x: number) => Math.round(x * 10) / 10 || 0; // || 0 evita -0
const IVA = 1.16;

export function reporteSemana(i: { porDia: Dia[]; previa: number; faltan: number; gastos: Gasto[]; sueldos: number; propinas: number }): Reporte {
  const total = round2(i.porDia.reduce((s, d) => s + d.total, 0));
  const bebidas = round2(i.porDia.reduce((s, d) => s + (d.bebidas ?? 0), 0));
  const faltanBebidas = i.porDia.filter((d) => d.total > 0 && d.bebidas == null).length;
  const gastos = resumenGastos(i.gastos);
  const de = (cat: string) => gastos.categorias.find((c) => c.categoria === cat)?.total ?? 0;
  const cocina = de("Proveedores de cocina");
  const barra = de("Proveedores de barra");
  // x ÷ (venta con IVA ÷ 1.16) = x × 1.16 ÷ venta con IVA.
  const sobre = (x: number, ventaConIva: number) => (ventaConIva > 0 ? un(((x * IVA) / ventaConIva) * 100) : null);
  const sobreVenta = (x: number) => (total > 0 ? un((x / total) * 100) : null);
  const utilidad = round2(total - gastos.total - i.sueldos);
  return {
    venta: { total, previa: i.previa, cambioPct: pctChange(total, i.previa), porDia: i.porDia, faltan: i.faltan },
    gastos,
    nomina: { sueldos: i.sueldos, propinas: i.propinas },
    indicadores: {
      food: faltanBebidas ? null : sobre(cocina, total - bebidas),
      beverage: faltanBebidas ? null : sobre(barra, bebidas),
      global: sobre(cocina + barra, total),
      faltanBebidas,
      nomina: sobreVenta(i.sueldos), // igual que los anillos de nómina (venta con IVA)
      utilidad,
      utilidadPct: sobreVenta(utilidad),
    },
  };
}

/** Costos de la semana con su meta y el aviso si se pasa (mismos textos en la vista y en el PDF). */
export function costos(i: Reporte["indicadores"]) {
  const filas: [string, number | null, number | null][] = [
    ["Costo de alimentos", i.food, 30],
    ["Costo de bebidas", i.beverage, 25],
    ["Costo global", i.global, null],
  ];
  return filas.map(([label, valor, meta]) => ({
    label,
    valor,
    meta: meta === null ? null : `Meta: menos de ${pct(meta)}`,
    pasa: meta !== null && valor !== null && valor > meta ? `Te estás pasando del ${pct(meta)}` : null,
  }));
}

export const faltanBebidasTxt = (n: number) => `Falta separar la venta de bebidas en ${n} ${n === 1 ? "día" : "días"}`;

/** true desde el domingo (week + 6) a las 19:00 locales. */
export function cerrada(week: string, ahora: Date, tz: string): boolean {
  const hoy = todayIso(ahora, tz);
  const domingo = weekDays(week)[6];
  if (hoy !== domingo) return hoy > domingo;
  const hora = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", hour: "2-digit" }).format(ahora));
  return hora >= 19;
}

/** "+25%" / "−8%" (cambio contra la semana anterior). */
export const cambioTxt = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${pct(Math.abs(n))}`;

export const valorDia = (d: { total: number; cerrado?: boolean }) => (d.cerrado && d.total === 0 ? "Cerrado" : money(d.total));

export const SEMANA_EN_CURSO = "Semana en curso: el reporte se cierra el domingo a las 7 de la noche.";

export const resumenLinea = (r: Reporte) =>
  `Venta ${money(r.venta.total)} · Gastos ${money(r.gastos.total)} · Sueldos ${money(r.nomina.sueldos)} · Utilidad estimada ${money(r.indicadores.utilidad)} (${pct(r.indicadores.utilidadPct)})`;
