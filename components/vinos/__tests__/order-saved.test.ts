import { describe, expect, it } from "vitest";
import { noBottles, savedOrderLines, type SavedOrder } from "../order-doc";
import type { Wine } from "../types";

const wine = { id: "w1", name: "Barolo", winery: "Cascina", color: "tinto", denomination: "DOCG", abv: 14, vintage: 2020 } as Wine;
const order: SavedOrder = {
  id: "o1",
  supplier_id: "s1",
  ordered_on: "2026-11-15",
  lines: [
    { id: "l1", wine_id: "w1", qty: 2, unit_cost: 500, received_at: null },
    { id: "l2", wine_id: "gone", qty: 1, unit_cost: 300, received_at: null },
  ],
};

describe("savedOrderLines", () => {
  it("usa el precio del renglon y conserva el vino eliminado", () => {
    const l = savedOrderLines(order, [wine]);
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ name: "Barolo", cost: 500, qty: 2, detail: "DOCG · 14% · 2020" });
    expect(l[1]).toMatchObject({ name: "Vino eliminado", color: null, cost: 300, detail: null });
  });
});

describe("noBottles", () => {
  it("solo vinos en carta con stock <= 0", () => {
    expect(noBottles({ on_list: true, stock: 0 })).toBe(true);
    expect(noBottles({ on_list: false, stock: 0 })).toBe(false);
    expect(noBottles({ on_list: true, stock: 2 })).toBe(false);
  });
});
