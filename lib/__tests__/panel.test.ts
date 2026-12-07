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
      { id: "x", weekly_salary: 3500, fixed_weekly: null },
      { id: "y", weekly_salary: 0, fixed_weekly: 2500 },
    ];
    const days = ["2026-11-09", "2026-11-10", "2026-11-11"];
    const points = { "x|2026-11-09": 1, "x|2026-11-10": 0.5, "x|2026-11-11": 0, "y|2026-11-09": 0.5 };
    // x: 7 - 1/2 (martes) - 1 (miércoles) = 5.5 -> 3500 ÷ 7 × 5.5 = 2750; y: fijo 2500.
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
      { id: "x", weekly_salary: 700, fixed_weekly: null }, // 100 por día
      { id: "y", weekly_salary: 0, fixed_weekly: 2500 },
    ];
    const points = Object.fromEntries([...prevDays, ...days.slice(0, 3)].flatMap((d) => [[`x|${d}`, 1], [`y|${d}`, 1]]));
    const m = weekMoney({ days, prevDays, today: "2026-11-11", sale, people, points, shifts: [], isOpen: () => true, tipPct: 0.1 });
    expect(m).toEqual({
      venta: 1000,
      ventaPrev: 3000, // 2, 3 y 4 de noviembre, no la semana completa (7000)
      propinas: 100,
      propinasPrev: 300,
      nomina: 2800, // va sumando: x lleva 3 de sus 7 días = 3 asistencias (300) + el fijo de y
      nominaPrev: 2800, // mismos 3 días de la semana pasada
    });
    expect(weekMoney({ days, prevDays, today: "2026-11-11", sale, people, points, shifts: [], isOpen: () => true, tipPct: 0.1, descuentos: 30 }).propinas).toBe(70);
    // La semana pasada también va neta: 300 − 50.
    expect(weekMoney({ days, prevDays, today: "2026-11-11", sale, people, points, shifts: [], isOpen: () => true, tipPct: 0.1, descuentosPrev: 50 }).propinasPrev).toBe(250);
    // Jueves 12 en pleno servicio, sin venta capturada: compara lunes a miércoles, no contra el jueves completo de la pasada.
    const jueves = weekMoney({ days, prevDays, today: "2026-11-12", sale, people, points, shifts: [], isOpen: () => true, tipPct: 0.1 });
    expect([jueves.venta, jueves.ventaPrev, jueves.propinasPrev]).toEqual([1000, 3000, 300]);
  });

  test("weekMoney: con 6 días abiertos cada día trabajado vale 1.17 (los $36,000 con 2 días de Andrés)", () => {
    const days = weekDays("2026-11-09");
    const prevDays = weekDays("2026-11-02");
    const people = [{ id: "x", weekly_salary: 3500, fixed_weekly: null }];
    // Lunes cerrado; hoy es miércoles: x vino martes y miércoles, igual que la semana pasada.
    const points = Object.fromEntries([prevDays[1], prevDays[2], days[1], days[2]].map((d) => [`x|${d}`, 1]));
    const m = weekMoney({ days, prevDays, today: days[2], sale: new Map(), people, points, shifts: [], isOpen: (d) => d !== days[0] && d !== prevDays[0], tipPct: 0.12, rest: 1 / 6 });
    // 2 × 7/6 asistencias exactas → 3500 / 7 × 2.3333 = 1166.67 (antes, redondeando a 2.33 primero: 1165). Antes daba la semana completa: 3500.
    expect(m.nomina).toBe(1166.67);
    expect(m.nominaPrev).toBe(1166.67);
    // Número fijo de Andrés: manda esta semana; el de la pasada se prorratea a los mismos 3 días de 7 (solo es la comparación).
    const f = weekMoney({ days, prevDays, today: days[2], sale: new Map(), people, points, shifts: [], isOpen: (d) => d !== days[0] && d !== prevDays[0], tipPct: 0.12, rest: 1 / 6, fijo: { x: 6 }, prevFijo: { x: 7 } });
    expect(f.nomina).toBe(3000); // 3500 / 7 × 6
    expect(f.nominaPrev).toBe(1500); // 3500 / 7 × 7 × 3/7
  });
});
