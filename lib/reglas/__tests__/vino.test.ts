import { describe, expect, test } from "vitest";
import { bottlePrice, formulaPrice, priceMismatch } from "../vino";

describe("vino", () => {
  test.each([
    [340, 1185],
    [330, 1150],
    [625, 2175], // 625*3*1.16 = 2175.0000000000005, no debe subir a 2180
    [475, 1655],
    [350, 1220],
    [800, 2320],
    [799, 2785],
  ])("bottlePrice(%i) = %i", (cost, price) => expect(bottlePrice(cost)).toBe(price));
  test("formulaPrice", () => {
    expect(formulaPrice(100)).toBeCloseTo(348, 5);
    expect(formulaPrice(800)).toBeCloseTo(2320, 5);
  });
  test("bottlePrice con otro step", () => expect(bottlePrice(340, 10)).toBe(1190));
  test("priceMismatch", () => {
    expect(priceMismatch(360, 1200)).toBe(true);
    expect(priceMismatch(340, 1185)).toBe(false);
    expect(priceMismatch(340, null)).toBe(false);
  });
});
