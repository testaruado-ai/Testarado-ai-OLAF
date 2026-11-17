import { describe, expect, it } from "vitest";
import { archivoValido, puedeLeerBarra } from "../reglas";

describe("puedeLeerBarra", () => {
  it("dueno siempre", () => expect(puedeLeerBarra("dueno", [])).toBe(true));
  it("jefe con barra", () => expect(puedeLeerBarra("jefe", ["barra"])).toBe(true));
  it("jefe sin barra", () => expect(puedeLeerBarra("jefe", ["cocina", "limpieza"])).toBe(false));
  it("personal no", () => expect(puedeLeerBarra("personal", ["barra"])).toBe(false));
});

describe("archivoValido", () => {
  it("PDF de 100 KB", () => expect(archivoValido({ type: "application/pdf", size: 100 * 1024 })).toBe(true));
  it("imagen", () => expect(archivoValido({ type: "image/png", size: 1000 })).toBe(false));
  it("PDF de 5 MB", () => expect(archivoValido({ type: "application/pdf", size: 5 * 1024 * 1024 })).toBe(false));
  it("null", () => expect(archivoValido(null)).toBe(false));
});
