import { resumenGastos, type Gasto } from "@/lib/caja";
import { money, pct } from "@/lib/format";
import { round2 } from "@/lib/reglas/dinero";
import { pctChange, todayIso, weekDays } from "@/lib/reglas/semana";

export type Reporte = {
  venta: { total: number; previa: number; cambioPct: number | null; porDia: { day: string; total: number; cerrado?: boolean }[]; faltan: number };
  gastos: ReturnType<typeof resumenGastos>;
  nomina: { sueldos: number; propinas: number };
  /** Porcentajes en 0..100 con 1 decimal; null sin venta. */
  indicadores: { food: number | null; beverage: number | null; nomina: number | null; utilidad: number; utilidadPct: number | null };
};

const un = (x: number) => Math.round(x * 10) / 10 || 0; // || 0 evita -0

export function reporteSemana(i: { porDia: { day: string; total: number; cerrado?: boolean }[]; previa: number; faltan: number; gastos: Gasto[]; sueldos: number; propinas: number }): Reporte {
  const total = round2(i.porDia.reduce((s, d) => s + d.total, 0));
  const gastos = resumenGastos(i.gastos);
  const de = (cat: string) => gastos.categorias.find((c) => c.categoria === cat)?.total ?? 0;
  const sobreVenta = (x: number) => (total > 0 ? un((x / total) * 100) : null);
  const utilidad = round2(total - gastos.total - i.sueldos);
  return {
    venta: { total, previa: i.previa, cambioPct: pctChange(total, i.previa), porDia: i.porDia, faltan: i.faltan },
    gastos,
    nomina: { sueldos: i.sueldos, propinas: i.propinas },
    indicadores: {
      food: sobreVenta(de("Proveedores de cocina")),
      beverage: sobreVenta(de("Proveedores de barra")),
      nomina: sobreVenta(i.sueldos),
      utilidad,
      utilidadPct: sobreVenta(utilidad),
    },
  };
}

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
