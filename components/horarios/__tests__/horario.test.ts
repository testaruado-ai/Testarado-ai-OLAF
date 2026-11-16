import { describe, expect, it } from "vitest";
import { CIERRE, TIMES, areaGroups, copyFromPrevious, daySummary, defaultEnd, endOptions, fmtTime, horarioFileName, type Person, type Shift } from "../horario";

const p = (id: string, name: string, area: string | null): Person => ({ id, name, area });
const sh = (staff_id: string, day: string, starts_at: string, ends_at: string | null): Shift => ({ staff_id, day, starts_at, ends_at });

describe("horas", () => {
  it("opciones de 07:00 a 23:30", () => {
    expect(TIMES[0]).toBe("07:00");
    expect(TIMES.at(-1)).toBe("23:30");
    expect(TIMES).toHaveLength(34);
  });
  it("salida por defecto: +8 h o Cierre", () => {
    expect(defaultEnd("07:00")).toBe("15:00");
    expect(defaultEnd("15:30")).toBe("23:30");
    expect(defaultEnd("16:00")).toBeNull();
  });
  it("endOptions: despues de la entrada y Cierre al final", () => {
    expect(endOptions("22:30")).toEqual(["23:00", "23:30", CIERRE]);
    expect(endOptions("23:30")).toEqual([CIERRE]);
  });
  it("fmtTime recorta segundos", () => expect(fmtTime("07:00:00")).toBe("07:00"));
});

describe("areaGroups", () => {
  it("orden fijo, resto alfabetico, sin area al final; personas por nombre", () => {
    const g = areaGroups([p("1", "Zoe", null), p("2", "Ana", "loza"), p("3", "Beto", "cocina"), p("4", "Luz", "terraza"), p("5", "Ari", "cocina"), p("6", "Eva", "sala"), p("7", "Max", "barra"), p("8", "Ivo", "admin")]);
    expect(g.map((x) => x.label)).toEqual(["Cocina", "Sala", "Barra", "Loza", "Admin", "Terraza", "Otros"]);
    expect(g[0].people.map((x) => x.name)).toEqual(["Ari", "Beto"]);
  });
});

describe("daySummary", () => {
  it("cuenta trabajan, cierran y descansan", () => {
    const people = [p("1", "A", "sala"), p("2", "B", "sala"), p("3", "C", "sala")];
    const shifts = [sh("1", "2026-11-17", "07:00", "15:00"), sh("2", "2026-11-17", "15:00", null), sh("9", "2026-11-17", "15:00", null), sh("3", "2026-11-18", "07:00", "15:00")];
    expect(daySummary(people, shifts, "2026-11-17")).toEqual({ on: 2, closing: 1, resting: 1 });
  });
  it("un dia sin turnos no tiene horario todavia: nadie descansa", () => {
    expect(daySummary([p("1", "A", "sala")], [], "2026-11-24")).toEqual({ on: 0, closing: 0, resting: 0 });
  });
});

describe("copyFromPrevious", () => {
  const people = [p("1", "A", "sala"), p("2", "B", "sala")];
  const days = ["2026-11-23", "2026-11-24", "2026-11-25"];
  const prev = [
    sh("1", "2026-11-16", "07:00:00", "15:00:00"),
    sh("1", "2026-11-17", "15:00:00", null),
    sh("2", "2026-11-17", "07:00:00", "15:00:00"),
    sh("3", "2026-11-17", "07:00:00", "15:00:00"),
    sh("2", "2026-11-18", "07:00:00", "15:00:00"),
  ];
  it("mueve +7 dias, sin pisar, sin dias cerrados ni inactivos", () => {
    const current = [sh("2", "2026-11-24", "10:00", "18:00")];
    const rows = copyFromPrevious(people, prev, current, days, (d) => d === "2026-11-23");
    expect(rows).toEqual([sh("1", "2026-11-24", "15:00", null), sh("2", "2026-11-25", "07:00", "15:00")]);
  });
});

describe("horarioFileName", () => {
  it("dia y semana", () => {
    expect(horarioFileName("Olaf Osteria", "2026-11-17", "dia")).toBe("Horario_Olaf_Osteria_Martes_17_Noviembre_2026.pdf");
    expect(horarioFileName("Olaf Osteria", "2026-11-16", "semana")).toBe("Horario_Olaf_Osteria_Semana_16_Noviembre_2026.pdf");
  });
  it("4 semanas", () => {
    expect(horarioFileName("Olaf Osteria", "2026-11-16", "mes")).toBe("Horario_Olaf_Osteria_4_Semanas_16_Noviembre_2026.pdf");
  });
  it("sin acentos ni simbolos; Miercoles y Sabado", () => {
    expect(horarioFileName("Café & Vino", "2026-11-18", "dia")).toBe("Horario_Cafe_Vino_Miercoles_18_Noviembre_2026.pdf");
    expect(horarioFileName("Olaf", "2026-11-21", "dia")).toBe("Horario_Olaf_Sabado_21_Noviembre_2026.pdf");
  });
});
