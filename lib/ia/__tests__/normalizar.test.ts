import { describe, expect, it } from "vitest";
import { normalizarFactura, normalizarReservas } from "../normalizar";

describe("normalizarFactura", () => {
  it("limpia una fila completa", () => {
    expect(
      normalizarFactura([{ nombre: "  Malbec ", bodega: " Zuccardi ", tipo: "TINTO", uva: " Malbec ", cantidad: "6", costo: 350.5 }]),
    ).toEqual([{ nombre: "Malbec", bodega: "Zuccardi", tipo: "tinto", uva: "Malbec", cantidad: 6, costo: 350.5 }]);
  });
  it("tipo sin acentos y minúsculas; desconocido es null", () => {
    const t = (tipo: unknown) => normalizarFactura([{ nombre: "x", tipo }])[0].tipo;
    expect(t("Rosádo")).toBe("rosado");
    expect(t("Naranja")).toBe("naranja");
    expect(t("espumoso")).toBeNull();
    expect(t(5)).toBeNull();
  });
  it("vacíos y no numéricos van a null", () => {
    expect(normalizarFactura([{ nombre: "x", bodega: "  ", uva: "", cantidad: "abc", costo: undefined }])[0]).toEqual({
      nombre: "x", bodega: null, tipo: null, uva: null, cantidad: null, costo: null,
    });
  });
  it("descarta filas sin nombre válido", () => {
    expect(normalizarFactura([null, "x", {}, { nombre: "  " }, { nombre: 3 }, { nombre: "ok" }])).toHaveLength(1);
  });
});

describe("normalizarReservas", () => {
  it("limpia una fila", () => {
    expect(normalizarReservas([{ hora: " 19:30 ", nombre: " Ana ", personas: "4" }])).toEqual([
      { hora: "19:30", nombre: "Ana", personas: 4 },
    ]);
  });
  it("personas se redondea a entero y debe ser mayor que 0", () => {
    const r = normalizarReservas([{ nombre: "A", personas: 3.6 }, { nombre: "B", personas: 0 }, { nombre: "C", personas: -2 }]);
    expect(r.map((x) => x.personas)).toEqual([4, null, null]);
  });
  it("hora vacía y personas inválidas son null", () => {
    expect(normalizarReservas([{ hora: " ", nombre: "Bo", personas: "x" }])).toEqual([{ hora: null, nombre: "Bo", personas: null }]);
  });
  it("descarta filas sin nombre", () => {
    expect(normalizarReservas([null, {}, { nombre: "" }, { nombre: "Ok" }])).toHaveLength(1);
  });
});
