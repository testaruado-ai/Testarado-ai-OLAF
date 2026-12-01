import { describe, expect, it } from "vitest";
import type { Gasto } from "@/lib/caja";
import { cambioTxt, cerrada, costos, faltanBebidasTxt, reporteSemana, resumenLinea, valorDia } from "../reporte";

const g = (id: string, monto: number, categoria: string | null): Gasto => ({
  id, day: "2026-11-17", monto, concepto: "x", categoria, origen: categoria ? "dueno" : "tarjeta", foto: null, creado_por: null, created_at: "2026-11-17T12:00:00Z",
});
const base = { porDia: [{ day: "2026-11-16", total: 100000 }], previa: 80000, faltan: 0, sueldos: 20000, propinas: 12000 };
const gastos = [g("1", 30000, "Proveedores de cocina"), g("2", 10000, "Proveedores de barra"), g("3", 500, null)];

describe("reporteSemana", () => {
  it("calcula indicadores sin restar propinas (global sobre la venta sin IVA; nómina con IVA, como los anillos)", () => {
    const r = reporteSemana({ ...base, gastos });
    expect(r.venta.total).toBe(100000);
    // Sin bebidas separadas: alimentos y bebidas null; 40,000 ÷ (100,000 ÷ 1.16) = 46.4 %; utilidad sigue con IVA.
    expect(r.indicadores).toEqual({ food: null, beverage: null, global: 46.4, faltanBebidas: 1, nomina: 20, utilidad: 39500, utilidadPct: 39.5 });
    expect(r.nomina).toEqual({ sueldos: 20000, propinas: 12000 });
    expect(r.gastos.total).toBe(40500);
  });

  it("sin venta: porcentajes null y utilidad negativa", () => {
    const r = reporteSemana({ ...base, porDia: [], previa: 0, gastos: [g("1", 500, null)], sueldos: 0, propinas: 0 });
    expect(r.indicadores).toEqual({ food: null, beverage: null, global: null, faltanBebidas: 0, nomina: null, utilidad: -500, utilidadPct: null });
    expect(r.venta.cambioPct).toBeNull();
    expect(resumenLinea(r)).toBe("Venta $0.00 · Gastos $500.00 · Sueldos $0.00 · Utilidad estimada -$500.00 (—)");
  });

  it("categoria desconocida cuenta en el total, no en food ni beverage", () => {
    const r = reporteSemana({ ...base, porDia: [{ day: "2026-11-16", total: 100000, bebidas: 20000 }], gastos: [g("1", 5000, "Mantenimiento")] });
    expect(r.gastos.total).toBe(5000);
    expect(r.indicadores.food).toBe(0);
    expect(r.indicadores.beverage).toBe(0);
  });

  it("fórmula de Andrés: venta sin IVA, alimentos = venta − bebidas, metas 30 % y 25 %", () => {
    // 116,000 con IVA, de la cual 34,800 bebidas → alimentos sin IVA 70,000 y bebidas sin IVA 30,000. El día cerrado no cuenta.
    const porDia = [
      { day: "2026-11-16", total: 58000, bebidas: 17400 },
      { day: "2026-11-17", total: 58000, bebidas: 17400 },
      { day: "2026-11-18", total: 0, cerrado: true },
    ];
    const r = reporteSemana({ ...base, porDia, sueldos: 20000, gastos: [g("1", 21700, "Proveedores de cocina"), g("2", 7200, "Proveedores de barra")] });
    expect(r.indicadores).toMatchObject({ food: 31, beverage: 24, global: 28.9, faltanBebidas: 0, nomina: 17.2 });
    expect(costos(r.indicadores)).toEqual([
      { label: "Costo de alimentos", valor: 31, meta: "Meta: menos de 30%", pasa: "Te estás pasando del 30%" },
      { label: "Costo de bebidas", valor: 24, meta: "Meta: menos de 25%", pasa: null },
      { label: "Costo global", valor: 28.9, meta: null, pasa: null },
    ]);
  });

  it("días con venta sin bebidas: alimentos y bebidas null, solo el global", () => {
    const porDia = [
      { day: "2026-11-16", total: 58000, bebidas: 17400 },
      { day: "2026-11-17", total: 58000 },
      { day: "2026-11-18", total: 0 },
    ];
    const r = reporteSemana({ ...base, porDia, gastos: [g("1", 21700, "Proveedores de cocina"), g("2", 7200, "Proveedores de barra")] });
    expect(r.indicadores).toMatchObject({ food: null, beverage: null, global: 28.9, faltanBebidas: 1 });
    expect(costos(r.indicadores).map((c) => c.pasa)).toEqual([null, null, null]);
    expect(faltanBebidasTxt(1)).toBe("Falta separar la venta de bebidas en 1 día");
    expect(faltanBebidasTxt(3)).toBe("Falta separar la venta de bebidas en 3 días");
  });

  it("exactamente en la meta no avisa", () => {
    const i = { food: 30, beverage: 25.1, global: 28, faltanBebidas: 0, nomina: null, utilidad: 0, utilidadPct: null };
    expect(costos(i).map((c) => c.pasa)).toEqual([null, "Te estás pasando del 25%", null]);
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
