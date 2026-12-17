import { describe, expect, it } from "vitest";
import { juntarStock, partesStock, proveedorComun, validarPrecios, validarVino } from "../vino";

describe("validarPrecios", () => {
  it.each(["0", "0.00"])("rechaza %s: la carta saldría en $0.00", (cero) => {
    expect(validarPrecios({ cost: "", price: cero, glass: "" })).toEqual({ ok: false, error: "Los montos van mayores que 0; si no hay, deja el campo vacío." });
  });
  it("vacío es null y los montos pasan a número", () => {
    expect(validarPrecios({ cost: " 350.50 ", price: "", glass: "180" })).toEqual({ ok: true, value: { cost: 350.5, bottle_price_override: null, glass_price: 180 } });
  });
  it.each(["1,500", "-5", "abc", "12.345"])("rechaza %s", (mal) => {
    expect(validarPrecios({ cost: mal, price: "", glass: "" })).toEqual({ ok: false, error: "Escribe los montos sin comas, por ejemplo 1500 o 1500.50." });
  });
});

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

describe("proveedorComun", () => {
  const provs = [{ id: "a" }, { id: "tm" }];
  it("elige el proveedor con más vinos e ignora los vinos sin proveedor", () => {
    expect(proveedorComun([{ supplier_id: "tm" }, { supplier_id: null }, { supplier_id: "tm" }, { supplier_id: "a" }], provs)).toBe("tm");
  });
  it("sin vinos con proveedor usa el primero de la lista, y sin lista queda vacío", () => {
    expect(proveedorComun([{ supplier_id: null }], provs)).toBe("a");
    expect(proveedorComun([], [])).toBe("");
  });
});
