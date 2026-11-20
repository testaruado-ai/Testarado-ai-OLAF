import { describe, expect, it } from "vitest";
import { ajusteParaTotal } from "../ajuste-total";

describe("ajusteParaTotal", () => {
  it("acepta coma y calcula contra el cálculo sin ajuste", () => {
    // calculado 5.83 + ajuste 0.5 = 6.33; escribe 7,2 → ajuste 1.37
    expect(ajusteParaTotal("7,2", { total: 6.33, actual: 0.5 }, 7)).toBe(1.37);
  });
  it("escribir el valor calculado da 0 (volver al cálculo)", () => {
    expect(ajusteParaTotal("5.83", { total: 6.33, actual: 0.5 }, 7)).toBe(0);
  });
  it("rechaza vacío, texto, negativo y fuera de límite", () => {
    const b = { total: 7, actual: 0 };
    expect(ajusteParaTotal("", b, 7)).toBeNull();
    expect(ajusteParaTotal("abc", b, 7)).toBeNull();
    expect(ajusteParaTotal("-1", b, 7)).toBeNull();
    expect(ajusteParaTotal("15", b, 7)).toBeNull();
    expect(ajusteParaTotal("22", b, 14)).toBeNull();
    expect(ajusteParaTotal("21", b, 14)).toBe(14);
  });
  it("propina con tope en 0: base sin tope -2, se muestra 0, escribe 2 → 4", () => {
    const base = 0 + -2; // asistencias 0 + tip_offset -2
    expect(ajusteParaTotal("2", { total: base + 0, actual: 0 }, 14)).toBe(4);
  });
});
