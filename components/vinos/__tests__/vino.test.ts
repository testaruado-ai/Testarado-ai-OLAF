import { describe, expect, it } from "vitest";
import { juntarStock, partesStock, validarVino } from "../vino";

describe("partes", () => {
  it("separa botellas y abierta", () => {
    expect(partesStock(1.4)).toEqual({ botellas: 1, abierta: 0.4 });
    expect(partesStock(0.6)).toEqual({ botellas: 0, abierta: 0.6 });
    expect(partesStock(3)).toEqual({ botellas: 3, abierta: 0 });
    expect(partesStock(2.9999999)).toEqual({ botellas: 3, abierta: 0 });
    expect(partesStock(1.4000000001)).toEqual({ botellas: 1, abierta: 0.4 });
  });
  it("stock negativo da cero", () => {
    expect(partesStock(-0.6)).toEqual({ botellas: 0, abierta: 0 });
  });
});

describe("juntar", () => {
  it("suma exacto", () => {
    expect(juntarStock(1, 0.4)).toBe(1.4);
    expect(juntarStock(2, 0.1)).toBe(2.1);
    expect(juntarStock(0, 0)).toBe(0);
  });
});

describe("vino válido", () => {
  it("limpia y normaliza", () => {
    expect(validarVino({ color: "tinto", name: " Barolo ", winery: "", grape: "" }, [])).toEqual({
      ok: true,
      value: { color: "tinto", name: "Barolo", winery: null, grape: null },
    });
    const r = validarVino({ color: "", name: "Barolo", winery: "", grape: "" }, []);
    expect(r.ok && r.value.color).toBeNull();
  });
  it("errores", () => {
    const f = { color: "tinto", name: "x", winery: "", grape: "" };
    expect(validarVino({ ...f, name: " " }, [])).toEqual({ ok: false, error: "Escribe el nombre." });
    expect(validarVino({ ...f, name: "a".repeat(121) }, [])).toEqual({ ok: false, error: "El nombre es muy largo." });
    expect(validarVino({ ...f, color: "verde" }, [])).toEqual({ ok: false, error: "Elige un tipo de la lista." });
  });
  it("repetido", () => {
    const otros = [{ name: "Barolo", winery: "Oddero" }];
    expect(validarVino({ color: "tinto", name: "barolo", winery: "ODDERO", grape: "" }, otros)).toEqual({ ok: false, error: "Ya existe." });
    expect(validarVino({ color: "tinto", name: "barolo", winery: "Otra", grape: "" }, otros).ok).toBe(true);
    expect(validarVino({ color: "", name: "Rosso", winery: "", grape: "" }, [{ name: "rosso", winery: null }])).toEqual({ ok: false, error: "Ya existe." });
  });
});
