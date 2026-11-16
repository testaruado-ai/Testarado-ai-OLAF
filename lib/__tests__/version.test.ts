import { describe, expect, test } from "vitest";
import { esNueva } from "../version";
import { modoInstalar } from "../instalar";

describe("esNueva (aviso de versión nueva)", () => {
  test("otra versión publicada: sí avisa", () => {
    expect(esNueva("dpl_a", "dpl_b")).toBe(true);
  });
  test("misma versión: no avisa", () => {
    expect(esNueva("dpl_a", "dpl_a")).toBe(false);
  });
  test("en la computadora (local) nunca avisa", () => {
    expect(esNueva("local", "dpl_b")).toBe(false);
  });
  test("respuesta rara (vacía, número, sin dato): no avisa", () => {
    expect(esNueva("dpl_a", "")).toBe(false);
    expect(esNueva("dpl_a", 3)).toBe(false);
    expect(esNueva("dpl_a", undefined)).toBe(false);
  });
});

describe("modoInstalar (botón Instalar app)", () => {
  test("ya instalada: no se muestra", () => {
    expect(modoInstalar(true, true, false)).toBe(null);
    expect(modoInstalar(true, false, true)).toBe(null);
  });
  test("el navegador ofrece instalar (Android, escritorio): botón", () => {
    expect(modoInstalar(false, true, false)).toBe("boton");
  });
  test("iPhone sin instalar: pasos de Compartir → Agregar a inicio", () => {
    expect(modoInstalar(false, false, true)).toBe("ios");
  });
  test("navegador que no permite instalar: no se muestra", () => {
    expect(modoInstalar(false, false, false)).toBe(null);
  });
});
