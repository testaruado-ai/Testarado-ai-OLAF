import { describe, expect, it } from "vitest";
import { archivoCaptura, puedeSubir } from "../reglas";

const MB = 1024 * 1024;

describe("archivoCaptura", () => {
  it.each(["image/jpeg", "image/png", "image/webp"])("acepta %s de 4 MB", (type) =>
    expect(archivoCaptura({ type, size: 4 * MB })).toBe(true),
  );
  it("rechaza PDF", () => expect(archivoCaptura({ type: "application/pdf", size: 1000 })).toBe(false));
  it("rechaza texto", () => expect(archivoCaptura({ type: "text/plain", size: 1000 })).toBe(false));
  it("rechaza 5 MB", () => expect(archivoCaptura({ type: "image/png", size: 5 * MB })).toBe(false));
  it("rechaza null", () => expect(archivoCaptura(null)).toBe(false));
});

describe("puedeSubir", () => {
  it("dueno y jefe sí", () => {
    expect(puedeSubir("dueno")).toBe(true);
    expect(puedeSubir("jefe")).toBe(true);
  });
  it("personal no", () => expect(puedeSubir("personal")).toBe(false));
});
