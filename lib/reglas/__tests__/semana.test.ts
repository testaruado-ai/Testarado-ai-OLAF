import { describe, expect, test } from "vitest";
import { parseWeek, pctChange, pickWeek, shiftWeek, todayIso, weekDays, weekStart } from "../semana";

const TZ = "America/Mexico_City";

describe("semana", () => {
  test("todayIso: 05:30 UTC sigue siendo el dia anterior en CDMX", () => {
    expect(todayIso(new Date("2026-11-16T05:30:00Z"), TZ)).toBe("2026-11-15");
  });
  test("weekStart: domingo 23:30 CDMX pertenece a la semana anterior", () => {
    expect(weekStart(new Date("2026-11-16T05:30:00Z"), TZ)).toBe("2026-11-09");
  });
  test("weekStart: lunes 00:30 CDMX inicia semana nueva", () => {
    expect(weekStart(new Date("2026-11-16T06:30:00Z"), TZ)).toBe("2026-11-16");
  });
  test("weekDays da 7 dias de lunes a domingo", () => {
    const d = weekDays("2026-11-09");
    expect(d).toHaveLength(7);
    expect(d[0]).toBe("2026-11-09");
    expect(d[6]).toBe("2026-11-15");
  });
  test("shiftWeek", () => {
    expect(shiftWeek("2026-11-09", -1)).toBe("2026-11-02");
    expect(shiftWeek("2026-11-09", 2)).toBe("2026-11-23");
  });
  test("pctChange", () => {
    expect(pctChange(110, 100)).toBe(10);
    expect(pctChange(5, 0)).toBeNull();
    expect(pctChange(112.34, 100)).toBe(12.3);
  });
  test("parseWeek acepta solo lunes ISO validos", () => {
    expect(parseWeek("2026-11-09", "X")).toBe("2026-11-09");
    expect(parseWeek("2026-11-10", "X")).toBe("X"); // martes
    expect(parseWeek("2026-02-30", "X")).toBe("X"); // fecha inexistente
    expect(parseWeek("basura", "X")).toBe("X");
    expect(parseWeek(undefined, "X")).toBe("X");
  });
});

describe("pickWeek", () => {
  test("usa la semana pedida si es lunes valido y no futura", () => {
    expect(pickWeek(undefined, "2026-11-16")).toBe("2026-11-16");
    expect(pickWeek("2026-11-09", "2026-11-16")).toBe("2026-11-09");
    expect(pickWeek("2026-11-23", "2026-11-16")).toBe("2026-11-16");
    expect(pickWeek("2026-11-10", "2026-11-16")).toBe("2026-11-16");
    expect(pickWeek("hola", "2026-11-16")).toBe("2026-11-16");
  });
  test("domingo 20:00 CDMX mas un dia abre la semana que empieza", () => {
    expect(weekStart(new Date(new Date("2026-11-16T02:00:00Z").getTime() + 86_400_000), TZ)).toBe("2026-11-16");
  });
});
