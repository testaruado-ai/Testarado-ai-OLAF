import { describe, expect, test } from "vitest";
import { edicion, onlyNew, type NewRow } from "../orden";

const r = (product_id: string): NewRow => ({ product_id, qty: 1, unit: "kg", status: "pendiente", from_week: null });

describe("onlyNew", () => {
  test("quita lo que ya esta en el pedido", () => {
    expect(onlyNew([r("a"), r("b")], new Set(["a"])).map((x) => x.product_id)).toEqual(["b"]);
  });
  test("deja una sola de las repetidas", () => {
    expect(onlyNew([r("a"), r("a"), r("b")], new Set()).map((x) => x.product_id)).toEqual(["a", "b"]);
  });
});

// Corregir un renglón ya guardado (5 dic 2026): lo que alguien escribe en Cantidad y Unidad.
describe("edicion", () => {
  test("cantidad mayor que 0 y unidad escrita", () => {
    expect(edicion("2", "kg")).toEqual({ qty: 2, unit: "kg" });
    expect(edicion(" 1.5 ", " caja ")).toEqual({ qty: 1.5, unit: "caja" });
  });
  test("acepta la coma decimal del teclado en español", () => {
    expect(edicion("1,5", "L")).toEqual({ qty: 1.5, unit: "L" });
  });
  test("no vale: cantidad vacía, en 0, negativa, con letras o con 3 decimales", () => {
    for (const c of ["", "0", "-1", "dos", "1.234", "1,2,3"]) expect(edicion(c, "kg")).toBeNull();
  });
  test("no vale: unidad vacía o de más de 30 letras", () => {
    expect(edicion("2", "  ")).toBeNull();
    expect(edicion("2", "x".repeat(31))).toBeNull();
    expect(edicion("2", "x".repeat(30))).not.toBeNull();
  });
});
