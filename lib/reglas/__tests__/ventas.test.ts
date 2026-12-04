import { describe, expect, test } from "vitest";
import { cashWithTips, dayIncome, dayTone, daySale, saleAverage, weekTotals, type SaleDay } from "../ventas";

const d: SaleDay = { day: "2026-11-09", cash: 1000, cash_tips: 100, debit: 500, credit: 400 };

describe("ventas", () => {
  test("daySale", () => expect(daySale(d)).toBe(1900));
  test("cashWithTips", () => expect(cashWithTips(d)).toBe(1100));
  test("weekTotals", () => {
    expect(weekTotals([d, d])).toEqual({ cash: 2000, cashTips: 200, card: 1800, total: 3800, cardTips: 0, ingreso: 4000 });
    expect(weekTotals([])).toEqual({ cash: 0, cashTips: 0, card: 0, total: 0, cardTips: 0, ingreso: 0 });
  });
  // Corte real del 1 dic 2026: el ingreso es lo que cobró la terminal ($11,235.55) más el efectivo ($0).
  test("el ingreso lleva ventas y propinas, en efectivo y con tarjeta", () => {
    const corte: SaleDay = { day: "2026-12-01", cash: 0, cash_tips: 0, debit: 3950, credit: 6190, debit_tips: 395, credit_tips: 700.55 };
    expect(dayIncome(corte)).toBe(11235.55);
    expect(daySale(corte)).toBe(10140);
    expect(weekTotals([corte, { ...corte, cash: 100, cash_tips: 20 }])).toMatchObject({ total: 20380, cardTips: 2191.1, ingreso: 22591.1 });
  });
});

test("saleAverage: promedia solo los días con venta", () => {
  expect(saleAverage([0, 13929.6, 15322.56, 19501.44, 27859.2, 34824, 27859.2])).toBe(23216);
  expect(saleAverage([0, 0, 0])).toBeNull();
  expect(saleAverage([])).toBeNull();
});

test("dayTone: igual o arriba del promedio es up, abajo es down, sin venta o sin promedio es null", () => {
  expect(dayTone(23216, 23216)).toBe("up");
  expect(dayTone(27859.2, 23216)).toBe("up");
  expect(dayTone(13929.6, 23216)).toBe("down");
  expect(dayTone(0, 23216)).toBeNull();
  expect(dayTone(500, null)).toBeNull();
});
