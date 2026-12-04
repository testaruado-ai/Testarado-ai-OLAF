import { describe, expect, it } from "vitest";
import { numeroFijo } from "../ajuste-total";

describe("numeroFijo", () => {
  it("acepta coma o punto y deja 2 decimales", () => {
    expect(numeroFijo("7,2", 14)).toBe(7.2);
    expect(numeroFijo(" 5.834 ", 14)).toBe(5.83);
  });
  it("0 vale: es no pagar, no 'sin fijar'", () => expect(numeroFijo("0", 14)).toBe(0));
  it("rechaza vacío, texto, negativo y más del tope", () => {
    for (const mal of ["", "abc", "-1", "14.5"]) expect(numeroFijo(mal, 14)).toBeNull();
    expect(numeroFijo("28", 28)).toBe(28);
  });
});
