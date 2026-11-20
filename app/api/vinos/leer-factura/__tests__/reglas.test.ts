import { describe, expect, it } from "vitest";
import { archivoFactura, puedeSubir } from "../reglas";

const MB = 1024 * 1024;

describe("archivoFactura", () => {
  it.each(["image/jpeg", "image/png", "image/webp", "application/pdf"])("acepta %s de 4 MB", (type) =>
    expect(archivoFactura({ type, size: 4 * MB })).toBe(true),
  );
  it("rechaza texto", () => expect(archivoFactura({ type: "text/plain", size: 1000 })).toBe(false));
  it("rechaza 5 MB", () => expect(archivoFactura({ type: "application/pdf", size: 5 * MB })).toBe(false));
  it("rechaza vacío y null", () => {
    expect(archivoFactura({ type: "image/png", size: 0 })).toBe(false);
    expect(archivoFactura(null)).toBe(false);
  });
});

describe("puedeSubir", () => {
  it("dueno y jefe sí", () => {
    expect(puedeSubir("dueno")).toBe(true);
    expect(puedeSubir("jefe")).toBe(true);
  });
  it("personal no", () => expect(puedeSubir("personal")).toBe(false));
});
