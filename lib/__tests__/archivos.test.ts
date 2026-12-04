import { describe, expect, it } from "vitest";
import { fotoDirecta, tipoLegible } from "../archivos";

describe("tipoLegible", () => {
  it.each(["image/jpeg", "image/png", "image/webp", "application/pdf"])("deja %s igual", (type) =>
    expect(tipoLegible({ type, name: "x" })).toBe(type),
  );
  it("texto y markdown van como text/plain", () => {
    expect(tipoLegible({ type: "text/markdown", name: "pedido.md" })).toBe("text/plain");
    expect(tipoLegible({ type: "text/plain", name: "lista.txt" })).toBe("text/plain");
  });
  it("un .md sin tipo (pasa en el iPhone) también", () => {
    expect(tipoLegible({ type: "", name: "Pedido semana.MD" })).toBe("text/plain");
    expect(tipoLegible({ type: "application/octet-stream", name: "lista.txt" })).toBe("text/plain");
  });
  it("un PDF sin tipo (pasa al elegirlo desde Archivos o WhatsApp) se reconoce por su nombre", () => {
    expect(tipoLegible({ type: "", name: "Pedido Cocina.PDF" })).toBe("application/pdf");
    expect(tipoLegible({ type: "application/octet-stream", name: "pedido.pdf" })).toBe("application/pdf");
  });
  it("otra foto (HEIC del iPhone, HEIF de Android) pasa: se convierte a JPEG antes de enviarla", () => {
    expect(tipoLegible({ type: "image/heic", name: "IMG_0412.HEIC" })).toBe("image/jpeg");
    expect(tipoLegible({ type: "image/heif", name: "foto.heif" })).toBe("image/jpeg");
    expect(fotoDirecta({ type: "image/heic" })).toBe(false);
    expect(fotoDirecta({ type: "image/jpeg" })).toBe(true);
  });
  it("lo demás no se puede leer", () => {
    expect(tipoLegible({ type: "application/zip", name: "a.zip" })).toBeNull();
    expect(tipoLegible({ type: "", name: "sin-extension" })).toBeNull();
    expect(tipoLegible({ type: "application/vnd.ms-excel", name: "pedido.xls" })).toBeNull();
  });
});
