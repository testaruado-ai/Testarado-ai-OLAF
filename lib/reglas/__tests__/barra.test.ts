import { describe, expect, test } from "vitest";
import { isLow, stock, suggestedOrder } from "../barra";

describe("barra", () => {
  test("stock", () => expect(stock(3, 0.4)).toBe(3.4));
  test("isLow", () => {
    expect(isLow(5, 10, null)).toBe(true);
    expect(isLow(10, 10, null)).toBe(true);
    expect(isLow(11, 10, null)).toBe(false);
    expect(isLow(1, null, null)).toBe(false);
    expect(isLow(1, 1, 1)).toBe(false);
    expect(isLow(0.9, 1, 1)).toBe(true);
    expect(isLow(4, 4, 4)).toBe(false);
    expect(isLow(0, 0, 0)).toBe(false);
  });
  test("suggestedOrder", () => {
    expect(suggestedOrder(40, 44, 66, 24)).toBe(2);
    expect(suggestedOrder(7, 12, 12)).toBe(5);
    expect(suggestedOrder(28, 24, 48)).toBe(0);
    expect(suggestedOrder(5, null, 10)).toBe(0);
    expect(suggestedOrder(5, 10, null)).toBe(0);
  });
});
