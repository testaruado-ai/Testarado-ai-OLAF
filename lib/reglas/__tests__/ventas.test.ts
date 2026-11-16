import { describe, expect, test } from "vitest";
import { cashWithTips, dayTone, daySale, saleAverage, weekTotals, type SaleDay } from "../ventas";

const d: SaleDay = { day: "2026-11-09", cash: 1000, cash_tips: 100, debit: 500, credit: 400 };

describe("ventas", () => {
  test("daySale", () => expect(daySale(d)).toBe(1900));
  test("cashWithTips", () => expect(cashWithTips(d)).toBe(1100));
  test("weekTotals", () => {
    expect(weekTotals([d, d])).toEqual({ cash: 2000, cashTips: 200, card: 1800, total: 3800 });
    expect(weekTotals([])).toEqual({ cash: 0, cashTips: 0, card: 0, total: 0 });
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
