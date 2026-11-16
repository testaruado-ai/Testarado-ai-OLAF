import { describe, expect, it } from "vitest";
import type { Person, Shift } from "../horario";
import { avisoText, suggestWeeks } from "../sugerir";

const p = (id: string, name: string, area: string | null): Person => ({ id, name, area });
const sh = (staff_id: string, day: string, starts_at: string, ends_at: string | null): Shift => ({ staff_id, day, starts_at, ends_at });

// start = lunes 2026-11-16; martes 17, 24, 1 dic, 8 dic
const START = "2026-11-16";
const run = (people: Person[], saved: Shift[], closed: (d: string) => boolean = () => false, weeks = 4) =>
  suggestWeeks({ people, saved, start: START, weeks, closed });
const ana = p("a", "Ana", "cocina");

describe("suggestWeeks", () => {
  it("repite el martes de 3 semanas armadas en los 4 martes", () => {
    const saved = ["2026-10-27", "2026-11-03", "2026-11-10"].map((d) => sh("a", d, "07:00", "15:00"));
    const r = run([ana], saved);
    expect(r.days).toHaveLength(28);
    const tue = r.rows.filter((s) => new Date(`${s.day}T00:00:00Z`).getUTCDay() === 2);
    expect(tue.map((s) => s.day)).toEqual(["2026-11-17", "2026-11-24", "2026-12-01", "2026-12-08"]);
    expect(tue.every((s) => s.starts_at === "07:00" && s.ends_at === "15:00")).toBe(true);
  });

  it("2 viejas contra 1 reciente: ganan las viejas (7+6 > 8); con 1 y 1 gana la reciente", () => {
    const old = (d: string) => sh("a", d, "15:00", null);
    const two = run([ana], [old("2026-10-27"), old("2026-11-03"), sh("a", "2026-11-10", "07:00", "15:00")], () => false, 1);
    expect(two.rows.find((s) => s.day === "2026-11-17")).toMatchObject({ starts_at: "15:00", ends_at: null });
    const one = run([ana], [old("2026-11-03"), sh("a", "2026-11-10", "07:00", "15:00")], () => false, 1);
    expect(one.rows.find((s) => s.day === "2026-11-17")).toMatchObject({ starts_at: "07:00", ends_at: "15:00" });
  });

  it("una semana sin ningun turno no cuenta como descanso", () => {
    // 10 nov y 3 nov armadas (otra persona), 27 oct vacia; Ana solo trabajo 27 oct... y el 10 nov
    const saved = [sh("a", "2026-11-10", "07:00", "15:00"), sh("b", "2026-11-03", "08:00", "16:00"), sh("a", "2026-10-20", "07:00", "15:00")];
    // 27 oct sin turnos de nadie: no cuenta. Ana: 10 nov trabajo (8), 3 nov descanso (7), 20 oct trabajo (6) => trabajo
    const r = run([ana, p("b", "Beto", "cocina")], saved, () => false, 1);
    expect(r.rows.find((s) => s.staff_id === "a" && s.day === "2026-11-17")).toBeTruthy();
    // si 27 oct contara como descanso, 7+6 descanso no cambiaria; prueba directa: solo 20 oct trabajo, 27 vacia, 3 nov armada con otra
    const r2 = run([ana, p("b", "Beto", "cocina")], [sh("a", "2026-10-20", "07:00", "15:00"), sh("b", "2026-11-03", "08:00", "16:00")], () => false, 1);
    // armadas: 3 nov (peso 8, Ana descanso) y 20 oct (peso 7, Ana trabajo) => descanso gana, nada
    expect(r2.rows.find((s) => s.staff_id === "a")).toBeUndefined();
    const r3 = run([ana, p("b", "Beto", "cocina")], [sh("a", "2026-10-20", "07:00", "15:00"), sh("b", "2026-10-13", "08:00", "16:00")], () => false, 1);
    // armadas: 20 oct (peso 8, Ana trabajo) y 13 oct (peso 7, descanso); 27 oct y 3 nov vacias no cuentan
    expect(r3.rows.find((s) => s.staff_id === "a" && s.day === "2026-11-17")).toBeTruthy();
  });

  it("dia cerrado: nada; turno ya guardado: nada y cuenta para la semana siguiente", () => {
    const saved = [sh("a", "2026-11-10", "07:00", "15:00"), sh("a", "2026-11-09", "07:00", "15:00")];
    const closedMon = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay() === 1;
    expect(run([ana], saved, closedMon).rows.filter((s) => new Date(`${s.day}T00:00:00Z`).getUTCDay() === 1)).toEqual([]);
    // martes 17 ya guardado distinto: no se pisa; el martes 24 usa ese turno guardado
    const r = run([ana], [...saved, sh("a", "2026-11-17", "09:00", "17:00")]);
    expect(r.rows.find((s) => s.day === "2026-11-17")).toBeUndefined();
    expect(r.rows.find((s) => s.day === "2026-11-24")).toMatchObject({ starts_at: "09:00", ends_at: "17:00" });
  });

  it("gana descansó, sin historial o persona fuera de people: nada", () => {
    expect(run([ana], [sh("a", "2026-11-10", "07:00", "15:00"), sh("b", "2026-11-03", "07:00", "15:00"), sh("b", "2026-10-27", "07:00", "15:00")], () => false, 1).rows).toEqual([]);
    expect(run([ana], []).rows).toEqual([]);
    const r = run([ana], [sh("zz", "2026-11-10", "07:00", "15:00")]);
    expect(r.rows).toEqual([]);
  });

  it("aviso de cierre cuando la sugerencia deja menos de lo normal", () => {
    const people = [ana, p("b", "Beto", "cocina")];
    const saved = [
      sh("a", "2026-11-05", "15:00", null), sh("b", "2026-11-05", "15:00", null),
      sh("a", "2026-11-12", "15:00", null), sh("b", "2026-11-12", "07:00", "15:00"),
    ];
    const r = run(people, saved, () => false, 1);
    expect(r.avisos).toEqual([{ day: "2026-11-19", area: "cocina", kind: "cierre", n: 1, usual: 2 }]);
    expect(avisoText(r.avisos[0])).toBe("Jue 19 · Cocina: 1 al cierre (normalmente 2)");
  });
});

describe("avisos: lo normal solo sale de lo guardado", () => {
  it("una semana destino a medias guardada no usa sus sugerencias como historial", () => {
    const people = [ana, p("b", "Beto", "cocina")];
    const saved = [
      sh("a", "2026-11-03", "07:00", "15:00"),
      sh("a", "2026-11-10", "07:00", "15:00"), sh("b", "2026-11-10", "07:00", "15:00"),
      sh("a", "2026-11-17", "07:00", "15:00"), // Beto sin guardar el 17: se le sugiere
    ];
    const r = run(people, saved, () => false, 2);
    expect(r.rows.some((s) => s.staff_id === "b" && s.day === "2026-11-17")).toBe(true);
    // normal del 24 = mediana de guardados 1,2,1 = 1; Ana trabaja: sin aviso
    expect(r.avisos.filter((a) => a.day === "2026-11-24")).toEqual([]);
  });
});

describe("avisoText", () => {
  it("turno y area vacia", () => {
    expect(avisoText({ day: "2026-11-17", area: "sala", kind: "turno", n: 2, usual: 3 })).toBe("Mar 17 · Sala: 2 en turno (normalmente 3)");
    expect(avisoText({ day: "2026-11-17", area: "", kind: "turno", n: 0, usual: 1 })).toBe("Mar 17 · Otros: 0 en turno (normalmente 1)");
  });
});
