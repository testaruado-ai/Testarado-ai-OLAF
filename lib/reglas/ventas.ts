import { round2 } from "./dinero";

/** bebidas: parte de bebidas de la venta, con IVA; null/ausente = no se separó. credit_tips y debit_tips: propina con tarjeta, como sale en el Corte X (0054 no las tenía: ausente = 0). */
export type SaleDay = { day: string; cash: number; cash_tips: number; debit: number; credit: number; credit_tips?: number; debit_tips?: number; bebidas?: number | null };

export const daySale = (d: SaleDay): number => round2(d.cash + d.debit + d.credit);
export const cashWithTips = (d: SaleDay): number => round2(d.cash + d.cash_tips);
const cardTips = (d: SaleDay): number => (d.credit_tips ?? 0) + (d.debit_tips ?? 0);
/** Todo lo que entró ese día: venta y propinas, en efectivo y con tarjeta. Es la base de la bolsa de propina (Andrés, 3 dic). */
export const dayIncome = (d: SaleDay): number => round2(d.cash + d.cash_tips + d.debit + d.credit + cardTips(d));

export function weekTotals(days: SaleDay[]) {
  const sum = (f: (d: SaleDay) => number) => round2(days.reduce((a, d) => a + f(d), 0));
  return {
    cash: sum((d) => d.cash),
    cashTips: sum((d) => d.cash_tips),
    card: sum((d) => d.debit + d.credit),
    total: sum((d) => d.cash + d.debit + d.credit),
    cardTips: sum(cardTips),
    ingreso: sum(dayIncome),
  };
}

export type Tone = "up" | "down";

/** Promedio de los días con venta; los días cerrados (0) no cuentan. */
export function saleAverage(sales: number[]): number | null {
  const open = sales.filter((s) => s > 0);
  return open.length ? round2(open.reduce((a, s) => a + s, 0) / open.length) : null;
}

export const dayTone = (sale: number, avg: number | null): Tone | null =>
  sale <= 0 || avg === null ? null : sale >= avg ? "up" : "down";
