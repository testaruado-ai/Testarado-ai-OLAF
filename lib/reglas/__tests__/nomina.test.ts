import { describe, expect, test } from "vitest";
import { expectedDays, restFraction, weekAttendance, weekAttendanceExact, weeklyPay } from "../nomina";

// Semana lun..dom; el lunes cierra. `d` arma los dias: puntos y si le tocaba venir.
const d = (points: number[], expected: boolean[]) => points.map((p, i) => ({ points: p, expected: expected[i] }));
const marADom = [false, true, true, true, true, true, true];

describe("weekAttendance (como Olaf Herramientas: empieza en 7)", () => {
  test("semana completa: 6 turnos y el descanso pagado = 7", () =>
    expect(weekAttendance(d([0, 1, 1, 1, 1, 1, 1], marADom))).toBe(7));
  test("dos descansos (5 turnos, vino a todos) = 7", () =>
    expect(weekAttendance(d([0, 1, 0, 1, 1, 1, 1], [false, true, false, true, true, true, true]))).toBe(7));
  test("falta el jueves y medio turno el domingo = 5.5", () =>
    expect(weekAttendance(d([0, 1, 1, 0, 1, 1, 0.5], marADom))).toBe(5.5));
  test("dia de mas sin turno suma; faltas restan", () =>
    expect(weekAttendance(d([0, 0.5, 1, 1, 0, 0, 1], [false, false, true, true, true, true, true]))).toBe(5.5));
  test("puede pasar de 7, como su herramienta (7.5)", () =>
    expect(weekAttendance(d([0.5, 1, 1, 1, 1, 1, 1], marADom))).toBe(7.5));
  test("no vino ningun dia = 0", () => expect(weekAttendance(d([0, 0, 0, 0, 0, 0, 0], marADom))).toBe(0));
  test("ajuste del dueño: alta a media semana (-3)", () =>
    expect(weekAttendance(d([0, 1, 1, 1, 1, 1, 1], marADom), false, -3)).toBe(4));
  test("ajuste nunca deja menos de 0", () =>
    expect(weekAttendance(d([0, 0, 0, 0, 0, 0, 1], marADom), false, -7)).toBe(0));
  test("ajuste positivo aunque no haya venido (lo decide el dueño)", () =>
    expect(weekAttendance(d([0, 0, 0, 0, 0, 0, 0], marADom), false, 2)).toBe(2));
  test("pago fijo cuenta solo lo que vino", () =>
    expect(weekAttendance(d([0, 0, 0, 0, 0, 1, 1], marADom), true)).toBe(2));
});

describe("weekAttendance a media semana (va sumando)", () => {
  // Martes a domingo le tocan (6 turnos); hoy es miércoles o jueves: los días que faltan no cuentan.
  const hasta = (n: number, points: number[]) => points.map((p, i) => ({ points: p, expected: i >= 1 && i <= n }));
  test("vino martes y miércoles = 2.33", () => expect(weekAttendance(hasta(2, [0, 1, 1, 0, 0, 0, 0]), false, 0, 1 / 6, 6)).toBe(2.33));
  test("vino martes, miércoles y jueves = 3.5", () => expect(weekAttendance(hasta(3, [0, 1, 1, 1, 0, 0, 0]), false, 0, 1 / 6, 6)).toBe(3.5));
  test("faltó el miércoles, con descanso: ese día suma 0", () => expect(weekAttendance(hasta(2, [0, 1, 0, 0, 0, 0, 0]), false, 0, 1 / 6, 6)).toBe(1.17));
  test("faltó el miércoles, sin descanso: suma 0.17", () => expect(weekAttendance(hasta(2, [0, 1, 0, 0, 0, 0, 0]), false, 0, 0, 6)).toBe(1.33));
  test("horario de 5 turnos: cada día vale 1.4", () => expect(weekAttendance(hasta(2, [0, 1, 1, 0, 0, 0, 0]), false, 0, 0, 5)).toBe(2.8));
  test("el ajuste del dueño se suma a lo que va", () => expect(weekAttendance(hasta(3, [0, 1, 1, 1, 0, 0, 0]), false, 1, 1 / 6, 6)).toBe(4.5));
});

describe("expectedDays", () => {
  const days = ["2026-11-09", "2026-11-10", "2026-11-11"];
  const open = (day: string) => day !== days[0];
  test("con turnos: solo sus dias de turno", () => {
    const e = expectedDays([{ staff_id: "a", day: days[2] }], open, "9999-12-31");
    expect(days.map((x) => e("a", x))).toEqual([false, false, true]);
  });
  test("sin turnos esa semana: los dias abiertos", () => {
    const e = expectedDays([{ staff_id: "a", day: days[2] }], open, "9999-12-31");
    expect(days.map((x) => e("b", x))).toEqual([false, true, true]);
  });
  test("turnos: los de toda la semana, aunque falten días", () => {
    const e = expectedDays([{ staff_id: "a", day: days[2] }], open, days[0]);
    expect(e.turnos?.("a", days)).toBe(1);
    expect(e.turnos?.("b", days)).toBe(2);
  });
  test("despues de hoy no cuenta", () => {
    const e = expectedDays([], open, days[1]);
    expect(days.map((x) => e("b", x))).toEqual([false, true, false]);
  });
});

describe("weeklyPay", () => {
  test("semanal: 7 asistencias = sueldo semanal", () => expect(weeklyPay({ weekly_salary: 2500, fixed_weekly: null }, 7)).toBe(2500));
  test("con medio turno: igual que Olaf Herramientas ($10,000, 6.5 asistencias)", () =>
    expect(weeklyPay({ weekly_salary: 2500, fixed_weekly: null }, 6.5)).toBe(2321.43));
  test("fijo semanal", () => expect(weeklyPay({ weekly_salary: 0, fixed_weekly: 2500 }, 2)).toBe(2500));
  test("fijo sin dias no paga", () => expect(weeklyPay({ weekly_salary: 0, fixed_weekly: 2500 }, 0)).toBe(0));
  test("fijo con medio dia paga", () => expect(weeklyPay({ weekly_salary: 0, fixed_weekly: 2500 }, 0.5)).toBe(2500));
});

describe("restFraction", () => {
  test("encendido: 1 / dias abiertos", () => {
    expect(restFraction({ falta_descanso: true, closed_weekdays: [1] })).toBe(1 / 6);
    expect(restFraction({ falta_descanso: true, closed_weekdays: [] })).toBe(1 / 7);
    expect(restFraction({ falta_descanso: true, closed_weekdays: [1, 2] })).toBe(1 / 5);
  });
  test("apagado o sin dato: 0", () => {
    expect(restFraction({ falta_descanso: false, closed_weekdays: [1] })).toBe(0);
    expect(restFraction({ closed_weekdays: [1] })).toBe(0);
  });
});

describe("weekAttendance con descanso", () => {
  const six = (p0: number) => [...[p0, 1, 1, 1, 1, 1].map((points) => ({ points, expected: true })), { points: 0, expected: false }];
  test("falta quita 1 + 1/N", () => expect(weekAttendance(six(0), false, 0, 1 / 6)).toBe(5.83));
  test("medio turno", () => expect(weekAttendance(six(0.5), false, 0, 1 / 6)).toBe(6.42));
  test("dia de mas suma", () =>
    expect(weekAttendance([...[1, 1, 1, 1, 1, 1].map((points) => ({ points, expected: true })), { points: 1, expected: false }], false, 0, 1 / 6)).toBe(8));
  test("rest = 0 no cambia", () => expect(weekAttendance(six(0))).toBe(6));
  test("pago 5.83", () => expect(weeklyPay({ weekly_salary: 3750, fixed_weekly: null }, 5.83)).toBe(3123.21));
});

describe("dinero exacto", () => {
  const six = [{ points: 0, expected: true }, ...[1, 1, 1, 1, 1].map((points) => ({ points, expected: true })), { points: 0, expected: false }];
  test("weeklyPay: sueldo semanal / 7 por asistencia", () => {
    expect(weeklyPay({ weekly_salary: 3500, fixed_weekly: null }, 7)).toBe(3500);
    expect(weeklyPay({ weekly_salary: 3500, fixed_weekly: null }, 1)).toBe(500);
  });
  test("weeklyPay: fijo", () => {
    expect(weeklyPay({ weekly_salary: 3500, fixed_weekly: 2000 }, 3)).toBe(2000);
    expect(weeklyPay({ weekly_salary: 3500, fixed_weekly: 2000 }, 0)).toBe(0);
  });
  test("weekAttendanceExact no redondea; weekAttendance si", () => {
    expect(weekAttendanceExact(six, false, 0, 1 / 6)).toBeCloseTo(5.8333, 4);
    expect(weekAttendance(six, false, 0, 1 / 6)).toBe(5.83);
  });
});
