import { describe, expect, it } from "vitest";
import type { Gasto } from "@/lib/caja";
import { cambioTxt, cerrada, reporteSemana, resumenLinea, valorDia } from "../reporte";

const g = (id: string, monto: number, categoria: string | null): Gasto => ({
  id, day: "2026-11-17", monto, concepto: "x", categoria, origen: categoria ? "dueno" : "tarjeta", foto: null, creado_por: null, created_at: "2026-11-17T12:00:00Z",
});
const base = { porDia: [{ day: "2026-11-16", total: 100000 }], previa: 80000, faltan: 0, sueldos: 20000, propinas: 12000 };
const gastos = [g("1", 30000, "Proveedores de cocina"), g("2", 10000, "Proveedores de barra"), g("3", 500, null)];

describe("reporteSemana", () => {
  it("calcula indicadores sin restar propinas", () => {
    const r = reporteSemana({ ...base, gastos });
    expect(r.venta.total).toBe(100000);
    expect(r.indicadores).toEqual({ food: 30, beverage: 10, nomina: 20, utilidad: 39500, utilidadPct: 39.5 });
    expect(r.nomina).toEqual({ sueldos: 20000, propinas: 12000 });
    expect(r.gastos.total).toBe(40500);
  });

  it("sin venta: porcentajes null y utilidad negativa", () => {
    const r = reporteSemana({ ...base, porDia: [], previa: 0, gastos: [g("1", 500, null)], sueldos: 0, propinas: 0 });
    expect(r.indicadores).toEqual({ food: null, beverage: null, nomina: null, utilidad: -500, utilidadPct: null });
    expect(r.venta.cambioPct).toBeNull();
    expect(resumenLinea(r)).toBe("Venta $0.00 · Gastos $500.00 · Sueldos $0.00 · Utilidad estimada -$500.00 (—)");
  });

  it("categoria desconocida cuenta en el total, no en food ni beverage", () => {
    const r = reporteSemana({ ...base, gastos: [g("1", 5000, "Mantenimiento")] });
    expect(r.gastos.total).toBe(5000);
    expect(r.indicadores.food).toBe(0);
    expect(r.indicadores.beverage).toBe(0);
  });

  it("utilidad negativa con venta", () => {
    const r = reporteSemana({ ...base, gastos: [g("1", 90000, "Proveedores de cocina")] });
    expect(r.indicadores.utilidad).toBe(-10000);
    expect(r.indicadores.utilidadPct).toBe(-10);
  });

  it("cambioPct", () => {
    expect(reporteSemana({ ...base, previa: 0, gastos }).venta.cambioPct).toBeNull();
    expect(reporteSemana({ ...base, previa: 80000, gastos }).venta.cambioPct).toBe(25);
  });

  it("resumenLinea", () => {
    const r = reporteSemana({ ...base, porDia: [{ day: "2026-11-16", total: 84320 }], gastos: [g("1", 31200, "Proveedores de cocina")], sueldos: 18400 });
    expect(resumenLinea(r)).toBe("Venta $84,320.00 · Gastos $31,200.00 · Sueldos $18,400.00 · Utilidad estimada $34,720.00 (41.2%)");
  });
});

describe("texto", () => {
  it("cambio con signo y dia cerrado", () => {
    expect(cambioTxt(25)).toBe("+25%");
    expect(cambioTxt(-8)).toBe("−8%");
    expect(cambioTxt(0)).toBe("0%");
    expect(valorDia({ total: 0, cerrado: true })).toBe("Cerrado");
    expect(valorDia({ total: 0 })).toBe("$0.00");
    expect(valorDia({ total: 5, cerrado: true })).toBe("$5.00");
  });
});

describe("cerrada", () => {
  const tz = "America/Mexico_City";
  it("cierra el domingo a las 19:00 locales", () => {
    expect(cerrada("2026-11-16", new Date("2026-11-23T00:59:00Z"), tz)).toBe(false); // dom 18:59
    expect(cerrada("2026-11-16", new Date("2026-11-23T01:00:00Z"), tz)).toBe(true); // dom 19:00
    expect(cerrada("2026-11-16", new Date("2026-11-23T15:00:00Z"), tz)).toBe(true); // lunes
    expect(cerrada("2026-11-16", new Date("2026-11-18T15:00:00Z"), tz)).toBe(false);
  });
});
