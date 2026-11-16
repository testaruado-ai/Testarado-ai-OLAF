import { describe, expect, test } from "vitest";
import { tipPool, tipShares } from "../propinas";

describe("propinas", () => {
  test("tipPool", () => expect(tipPool(121642.27, 0.1)).toBe(12164.23));
  test("tipShares reparte por puntos", () => {
    const r = tipShares(1000, [{ id: "a", points: 3 }, { id: "b", points: 1 }]);
    expect(r.pointValue).toBe(250);
    expect(r.shares).toEqual([{ id: "a", amount: 750 }, { id: "b", amount: 250 }]);
  });
  test("tipShares sin personas", () => {
    expect(tipShares(1000, []).pointValue).toBe(0);
    expect(tipShares(1000, []).shares).toEqual([]);
  });
  test("tipShares con puntos en cero", () => {
    const r = tipShares(1000, [{ id: "a", points: 0 }]);
    expect(r.pointValue).toBe(0);
    expect(r.shares).toEqual([{ id: "a", amount: 0 }]);
  });
  test("tipShares suma exacto la bolsa (centavos por mayor residuo)", () => {
    const sum = (r: ReturnType<typeof tipShares>) => Math.round(r.shares.reduce((a, s) => a + s.amount * 100, 0));
    const tres = tipShares(100, [{ id: "a", points: 1 }, { id: "b", points: 1 }, { id: "c", points: 1 }]);
    expect(sum(tres)).toBe(10000);
    expect(tres.shares.map((s) => s.amount)).toEqual([33.34, 33.33, 33.33]);
    const siete = tipShares(13929.6, Array.from({ length: 7 }, (_, i) => ({ id: `p${i}`, points: 8 })));
    expect(sum(siete)).toBe(1392960);
    const medios = tipShares(13929.6, [{ id: "a", points: 20.5 }, { id: "b", points: 17 }, { id: "c", points: 18.5 }]);
    expect(sum(medios)).toBe(1392960);
  });
});
