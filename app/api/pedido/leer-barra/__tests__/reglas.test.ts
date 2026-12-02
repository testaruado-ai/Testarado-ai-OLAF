import { describe, expect, it } from "vitest";
import { archivoValido, esArea, puedeLeer } from "../reglas";

describe("puedeLeer", () => {
  it("dueno siempre", () => expect(puedeLeer("dueno", [], "cocina")).toBe(true));
  it("jefe de esa área", () => expect(puedeLeer("jefe", ["barra"], "barra")).toBe(true));
  it("jefe de otra área no", () => expect(puedeLeer("jefe", ["cocina", "limpieza"], "barra")).toBe(false));
  it("personal no", () => expect(puedeLeer("personal", ["barra"], "barra")).toBe(false));
});

describe("esArea", () => {
  it("solo las tres del pedido", () => {
    expect(["barra", "cocina", "limpieza"].every(esArea)).toBe(true);
    expect(esArea("sala")).toBe(false);
  });
});

describe("archivoValido", () => {
  it.each(["application/pdf", "image/jpeg", "image/png", "image/webp", "text/plain"])("acepta %s", (type) =>
    expect(archivoValido({ type, size: 100 * 1024 })).toBe(true),
  );
  it("otro tipo no", () => expect(archivoValido({ type: "application/zip", size: 1000 })).toBe(false));
  it("de 5 MB no", () => expect(archivoValido({ type: "application/pdf", size: 5 * 1024 * 1024 })).toBe(false));
  it("null", () => expect(archivoValido(null)).toBe(false));
});
