import { describe, expect, it } from "vitest";
import { seccionesBarra, validarProducto } from "../producto";

const f = { name: "Gin Hendricks", section: "Gin", unit: "bt", min: "1", max: "3" };
const value = { name: "Gin Hendricks", section: "Gin", unit: "bt", min_qty: 1, max_qty: 3 };
const err = (x: Partial<typeof f>, otros: string[] = []) => validarProducto({ ...f, ...x }, otros);

describe("validarProducto", () => {
  it("guarda limpio", () => {
    expect(validarProducto(f, [])).toEqual({ ok: true, value });
    expect(err({ name: "  Gin Hendricks " })).toEqual({ ok: true, value });
  });

  it("acepta coma decimal y vacíos", () => {
    expect(err({ min: "1,5" })).toMatchObject({ ok: true, value: { min_qty: 1.5 } });
    expect(err({ min: "", max: "" })).toMatchObject({ ok: true, value: { min_qty: null, max_qty: null } });
  });

  it("errores con su texto", () => {
    expect(err({ name: " " })).toEqual({ ok: false, error: "Escribe el nombre." });
    expect(err({ name: "a".repeat(81) })).toEqual({ ok: false, error: "El nombre es muy largo (máximo 80 letras)." });
    expect(err({ section: "" })).toEqual({ ok: false, error: "Elige la sección." });
    expect(err({ unit: "" })).toEqual({ ok: false, error: "Elige la unidad." });
    const num = { ok: false, error: "Mínimo y máximo deben ser números de 0 en adelante." };
    expect(err({ min: "-1" })).toEqual(num);
    expect(err({ max: "abc" })).toEqual(num);
    expect(err({ min: "4", max: "3" })).toEqual({ ok: false, error: "El mínimo no puede ser mayor que el máximo." });
  });

  it("repetido sin importar mayúsculas", () => {
    expect(validarProducto(f, ["gin hendricks"])).toEqual({ ok: false, error: "Ya existe en Barra." });
    expect(validarProducto(f, ["Gin Bombay"]).ok).toBe(true);
  });
});

describe("seccionesBarra", () => {
  it("deja fuera vinos y conserva el orden", () => {
    const p = ["Mezcal", "Vino tinto", "Gin", "Mezcal", "vino blanco"].map((section) => ({ section }));
    expect(seccionesBarra(p)).toEqual(["Mezcal", "Gin"]);
  });
});
