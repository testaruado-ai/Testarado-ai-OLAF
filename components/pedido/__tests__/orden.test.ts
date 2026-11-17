import { describe, expect, test } from "vitest";
import { onlyNew, type NewRow } from "../orden";

const r = (product_id: string): NewRow => ({ product_id, qty: 1, unit: "kg", status: "pendiente", from_week: null });

describe("onlyNew", () => {
  test("quita lo que ya esta en el pedido", () => {
    expect(onlyNew([r("a"), r("b")], new Set(["a"])).map((x) => x.product_id)).toEqual(["b"]);
  });
  test("deja una sola de las repetidas", () => {
    expect(onlyNew([r("a"), r("a"), r("b")], new Set()).map((x) => x.product_id)).toEqual(["a", "b"]);
  });
});
