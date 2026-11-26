import { describe, expect, test } from "vitest";
import { weekDays } from "@/lib/reglas/semana";
import { barAlerts, payroll, weekMoney } from "../panel";

const p = (id: string, min: number | null, max: number | null = 10) =>
  ({ id, name: id, unit: "botella", purchase_unit: null, units_per_purchase: 1, min_qty: min, max_qty: max });

describe("panel", () => {
  test("barAlerts: solo bajo mínimo con conteo, del más urgente al menos", () => {
    const counts = new Map([
      ["a", { bottles: 3, points: 0 }], // 3/4 = 0.75
      ["b", { bottles: 1, points: 0.5 }], // 1.5/6 = 0.25
      ["c", { bottles: 9, points: 0 }], // arriba del mínimo
      ["d", { bottles: 0, points: 0 }], // mínimo 0: lo más urgente
      ["e", { bottles: 1, points: 0 }], // sin mínimo
    ]);
    const out = barAlerts([p("a", 4), p("b", 6), p("c", 4), p("d", 0), p("e", null), p("f", 5)], counts);
    expect(out.map((x) => x.name)).toEqual(["d", "b", "a"]);
    expect(out[1]).toEqual({ id: "b", name: "b", stock: 1.5, min: 6, sugerido: 9, unit: "botella" });
  });

  test("barAlerts: stock = mínimo = máximo no alerta", () => {
    expect(barAlerts([p("g", 1, 1)], new Map([["g", { bottles: 1, points: 0 }]]))).toEqual([]);
  });

  test("payroll: empieza en 7 y resta faltas (½ por medio turno); pago fijo si trabajó al menos medio día", () => {
    const staff = [
      { id: "x", monthly_salary: 14000, fixed_weekly: null },
      { id: "y", monthly_salary: 0, fixed_weekly: 2500 },
    ];
    const days = ["2026-11-09", "2026-11-10", "2026-11-11"];
    const points = { "x|2026-11-09": 1, "x|2026-11-10": 0.5, "x|2026-11-11": 0, "y|2026-11-09": 0.5 };
    // x: 7 - 1/2 (martes) - 1 (miércoles) = 5.5 -> 14000/28*5.5 = 2750; y: fijo 2500.
    expect(payroll(staff, days, points, () => true)).toBe(5250);
  });

  test("weekMoney: un miércoles compara lunes a miércoles contra lunes a miércoles", () => {
    const days = weekDays("2026-11-09");
    const prevDays = weekDays("2026-11-02");
    const sale = new Map(
      [...prevDays.map((d) => [d, 1000] as const), ["2026-11-10", 500] as const, ["2026-11-11", 500] as const].map(([day, cash]) => [
        day,
        { day, cash, cash_tips: 0, debit: 0, credit: 0 },
      ]),
    );
    const people = [
      { id: "x", monthly_salary: 2800, fixed_weekly: null }, // 100 por día
      { id: "y", monthly_salary: 0, fixed_weekly: 2500 },
    ];
    const points = Object.fromEntries([...prevDays, ...days.slice(0, 3)].flatMap((d) => [[`x|${d}`, 1], [`y|${d}`, 1]]));
    const m = weekMoney({ days, prevDays, today: "2026-11-11", sale, people, points, shifts: [], isOpen: () => true, tipPct: 0.1 });
    expect(m).toEqual({
      venta: 1000,
      ventaPrev: 3000, // 2, 3 y 4 de noviembre, no la semana completa (7000)
      propinas: 100,
      propinasPrev: 300,
      nomina: 3200, // x sin faltas hasta hoy = 7 asistencias (700) + el fijo de y
      nominaPrev: 3200, // mismos días de la semana pasada, también sin faltas
    });
    expect(weekMoney({ days, prevDays, today: "2026-11-11", sale, people, points, shifts: [], isOpen: () => true, tipPct: 0.1, descuentos: 30 }).propinas).toBe(70);
    // La semana pasada también va neta: 300 − 50.
    expect(weekMoney({ days, prevDays, today: "2026-11-11", sale, people, points, shifts: [], isOpen: () => true, tipPct: 0.1, descuentosPrev: 50 }).propinasPrev).toBe(250);
    // Jueves 12 en pleno servicio, sin venta capturada: compara lunes a miércoles, no contra el jueves completo de la pasada.
    const jueves = weekMoney({ days, prevDays, today: "2026-11-12", sale, people, points, shifts: [], isOpen: () => true, tipPct: 0.1 });
    expect([jueves.venta, jueves.ventaPrev, jueves.propinasPrev]).toEqual([1000, 3000, 300]);
  });
});
