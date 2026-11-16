import { expect, test } from "vitest";
import { ubicacionError } from "../ubicacion";

test("codigo del navegador a motivo", () => {
  expect(ubicacionError(1)).toBe("negado");
  expect(ubicacionError(2)).toBe("sin_gps");
  expect(ubicacionError(3)).toBe("sin_gps");
});
