import { describe, expect, test } from "vitest";
import {
  bolsaLine, countableDays, firmadasTexto, defaultSalary, defaultWeek, prevElapsed, fillFromShifts, nominaFileName, pagoNomina, pagoPropina, pagoSemana, payRows, payTotals, saleAlertText, saleAlerts,
  scheduleDiffs, sectionFromParams, sectionToOpen, stepTone, weekPeople, type Paid, type PayRow,
} from "../cierre";
import { expectedDays } from "@/lib/reglas/nomina";
import { netPool, tipPool } from "@/lib/reglas/propinas";
import { weekTotals } from "@/lib/reglas/ventas";
import { pointKey, type Person } from "../types";

const semana = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"];
const sale = (day: string, cash: number) => ({ day, cash, cash_tips: 0, debit: 0, credit: 0 });
const person = (id: string, o: Partial<Person> = {}): Person => ({
  id, name: id, area: "sala", weekly_salary: 3750, fixed_weekly: null, gets_tips: true, active: true, user_id: null, tip_offset: 0, ...o,
});

describe("semaforo", () => {
  test("stepTone", () => {
    expect(stepTone(0, 0)).toBe("none");
    expect(stepTone(0, 6)).toBe("down");
    expect(stepTone(3, 6)).toBe("ref");
    expect(stepTone(6, 6)).toBe("ok");
  });
  test("countableDays", () =>
    expect(countableDays(semana, (d) => d === "2026-11-09", "2026-11-12")).toEqual(["2026-11-10", "2026-11-11", "2026-11-12"]));
});

describe("saleAlerts", () => {
  test("falta", () => {
    const a = saleAlerts([sale("2026-11-12", 0)], ["2026-11-12"]);
    expect(a).toEqual([{ day: "2026-11-12", kind: "falta", total: 0, normal: 0 }]);
    expect(saleAlertText(a[0])).toBe("Falta la venta del jue 12");
  });
  test("alto", () => {
    const rows = [sale("2026-11-10", 20000), sale("2026-11-11", 22000), sale("2026-11-13", 21000), sale("2026-11-14", 210000)];
    const a = saleAlerts(rows, semana.slice(1, 6));
    expect(a.filter((x) => x.kind === "alto")).toEqual([{ day: "2026-11-14", kind: "alto", total: 210000, normal: 21000 }]);
    expect(saleAlertText(a.find((x) => x.kind === "alto")!)).toBe(
      "Sáb 14: $210,000.00, más del triple de lo normal ($21,000.00). ¿Un cero de más?",
    );
  });
  test("bajo", () => {
    const rows = [sale("2026-11-10", 5000), sale("2026-11-11", 20000), sale("2026-11-12", 22000), sale("2026-11-13", 21000)];
    const a = saleAlerts(rows, semana.slice(1, 5));
    expect(a).toEqual([{ day: "2026-11-10", kind: "bajo", total: 5000, normal: 21000 }]);
    expect(saleAlertText(a[0])).toBe("Mar 10: $5,000.00, menos de un tercio de lo normal");
  });
  test("menos de 3 dias con venta no avisa", () => {
    const rows = [sale("2026-11-10", 1000), sale("2026-11-11", 90000)];
    expect(saleAlerts(rows, ["2026-11-10", "2026-11-11"])).toEqual([]);
  });
});

describe("asistencia contra horario", () => {
  const countable = ["2026-11-10", "2026-11-11"];
  test("fillFromShifts llena dia sin asistencia", () =>
    expect(
      fillFromShifts({
        activeIds: ["a", "b"],
        shifts: [{ staff_id: "a", day: "2026-11-10" }, { staff_id: "b", day: "2026-11-10" }],
        attendance: [],
        countable,
      }),
    ).toEqual([{ staff_id: "a", day: "2026-11-10", points: 1 }, { staff_id: "b", day: "2026-11-10", points: 1 }]));
  test("no llena dia con una fila aunque valga 0", () =>
    expect(
      fillFromShifts({
        activeIds: ["a", "b"],
        shifts: [{ staff_id: "a", day: "2026-11-10" }, { staff_id: "b", day: "2026-11-10" }],
        attendance: [{ staff_id: "a", day: "2026-11-10", source: "manual" }],
        countable,
      }),
    ).toEqual([]));
  test("un dia con solo filas de marcas se sigue llenando", () =>
    expect(
      fillFromShifts({
        activeIds: ["a", "b"],
        shifts: [{ staff_id: "a", day: "2026-11-10" }, { staff_id: "b", day: "2026-11-10" }],
        attendance: [{ staff_id: "a", day: "2026-11-10", source: "marcas" }],
        countable,
      }).map((r) => r.staff_id),
    ).toEqual(["a", "b"])); // "a" ya tiene fila de marca: el upsert con ignoreDuplicates no la pisa
  test("no llena fuera de countable ni a inactivos", () =>
    expect(
      fillFromShifts({
        activeIds: ["a"],
        shifts: [{ staff_id: "a", day: "2026-11-13" }, { staff_id: "z", day: "2026-11-10" }],
        attendance: [],
        countable,
      }),
    ).toEqual([]));

  const days = ["2026-11-10", "2026-11-11"];
  const shifts = [{ staff_id: "a", day: "2026-11-10" }, { staff_id: "b", day: "2026-11-10" }, { staff_id: "c", day: "2026-11-10" }];
  test("scheduleDiffs", () => {
    const points = { [pointKey("a", days[0])]: 0.5, [pointKey("b", days[0])]: 1, [pointKey("d", days[0])]: 1 };
    // a: turno con 1/2; b: ok; c: turno sin fila (0); d: punto sin turno
    expect([...scheduleDiffs(points, shifts, ["a", "b", "c", "d"], days)].sort()).toEqual(
      [pointKey("a", days[0]), pointKey("c", days[0]), pointKey("d", days[0])].sort(),
    );
  });
  test("scheduleDiffs ignora dias sin turnos", () =>
    expect(scheduleDiffs({ [pointKey("a", days[1])]: 1 }, shifts, ["a"], [days[1]]).size).toBe(0));
});

describe("weekPeople", () => {
  test("activos, inactivos con puntos o con pago", () => {
    const staff = [person("a"), person("b", { active: false }), person("c", { active: false }), person("d", { active: false })];
    const points = { [pointKey("b", semana[0])]: 0.5 };
    expect(weekPeople(staff, points, semana, ["c"]).map((p) => p.id)).toEqual(["a", "b", "c"]);
  });
});

describe("payRows", () => {
  const pts = (id: string, n: number) => Object.fromEntries(semana.slice(0, n).map((d) => [pointKey(id, d), 1]));
  const pool = 2000;
  const paid: Paid = { staff_id: "a", dias: 5, puntos: 5, nomina: 2142.86, propina: 1000, propina_paid_at: "2026-11-17T10:00:00Z" };
  const two = (na: number) => ({ people: [person("a"), person("b")], points: { ...pts("a", na), ...pts("b", 5) }, days: semana, pool });

  test("sin pago calcula nomina y propina", () => {
    const { rows, pointValue, totalPoints } = payRows({ expected: () => true, ...two(5), paid: [] });
    expect(totalPoints).toBe(10);
    expect(pointValue).toBe(200);
    expect(rows[0]).toMatchObject({ days: 5, points: 5, nomina: 2678.57, propina: 1000, total: 3678.57, paid: null, now: null });
  });
  test("pagado sin cambios", () => {
    const { rows } = payRows({ expected: () => true, ...two(5), paid: [paid] });
    expect(rows[0]).toMatchObject({ nomina: 2142.86, propina: 1000, total: 3142.86, now: null });
  });
  test("pagado con propina distinta muestra now", () => {
    const { rows } = payRows({ expected: () => true, ...two(5), paid: [{ ...paid, propina: 1243.71 }] });
    expect(rows[0]).toMatchObject({ propina: 1243.71, total: 3386.57, now: { nomina: 2678.57, propina: 1000, total: 3678.57 } });
  });
  test("propina sin pagar muestra la de hoy y no hay now", () => {
    const { rows } = payRows({ expected: () => true, ...two(5), paid: [{ ...paid, propina: 50, propina_paid_at: null }] });
    expect(rows[0]).toMatchObject({ propina: 1000, propinaHoy: 1000, now: null });
  });
  test("propina congelada, propinaHoy es la de hoy", () => {
    const { rows } = payRows({ expected: () => true, ...two(5), paid: [{ ...paid, propina: 50, propina_paid_at: "2026-11-17T10:00:00Z" }] });
    expect(rows[0]).toMatchObject({ propina: 50, propinaHoy: 1000 });
  });
  test("sueldo distinto no dispara now", () => {
    const { rows } = payRows({ expected: () => true, ...two(5), people: [person("a", { weekly_salary: 5000 }), person("b")], paid: [paid] });
    expect(rows[0].now).toBeNull();
    expect(rows[0].nomina).toBe(2142.86);
  });
  test("dias distintos dan now", () => {
    const { rows } = payRows({ expected: () => true, ...two(4), paid: [paid] });
    expect(rows[0].days).toBe(4);
    expect(rows[0].now).not.toBeNull();
  });
  test("pago fijo pagado: mismo total no dispara now aunque cambien los dias", () => {
    const e = person("e", { fixed_weekly: 2500, gets_tips: false, weekly_salary: 0 });
    const { rows } = payRows({ expected: () => true, people: [e], points: pts("e", 4), days: semana, pool, paid: [{ staff_id: "e", dias: 3, puntos: 0, nomina: 2500, propina: 0 }] });
    expect(rows[0]).toMatchObject({ total: 2500, now: null });
  });
  test("pagado con monto 0 sigue", () => {
    const { rows } = payRows({ expected: () => true, people: [person("a")], points: {}, days: semana, pool, paid: [paid] });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ total: 3142.86, now: { nomina: 0, propina: 0, total: 0 } });
  });
  test("sin pago ni monto no sale", () =>
    expect(payRows({ expected: () => true, people: [person("a")], points: {}, days: semana, pool, paid: [] }).rows).toEqual([]));
  test("pago fijo sin propina", () => {
    const e = person("e", { fixed_weekly: 2500, gets_tips: false, weekly_salary: 0 });
    const { rows, totalPoints } = payRows({ expected: () => true, people: [e, person("a")], points: { ...pts("e", 3), ...pts("a", 2) }, days: semana, pool, paid: [] });
    expect(rows[0]).toMatchObject({ nomina: 2500, propina: 0, points: 0, days: 3 });
    expect(totalPoints).toBe(2);
  });
  const solo = (o: Partial<Person>, n: number, extra: object = {}) =>
    payRows({ expected: () => true, people: [person("a", o)], points: pts("a", n), days: semana, pool, paid: [], ...extra });
  test("tip_offset -1 con 7 asistencias da 6 puntos", () => {
    const r = solo({ tip_offset: -1 }, 7);
    expect(r.rows[0].points).toBe(6);
    expect(r.puntos).toEqual({ a: 6 });
  });
  test("tip_offset +2 sin asistencias da 0 puntos", () => expect(solo({ tip_offset: 2 }, 0).puntos).toEqual({ a: 0 }));
  test("tip_offset +2 con 7 asistencias da 9", () => expect(solo({ tip_offset: 2 }, 7).rows[0].points).toBe(9));
  test("tipAjuste +2 suma a los puntos", () => expect(solo({}, 7, { tipAjuste: { a: 2 } }).rows[0].points).toBe(9));
  test("puntos nunca bajan de 0", () => {
    const half = payRows({ expected: () => true, people: [person("a", { tip_offset: -1 })], points: { [pointKey("a", semana[0])]: 0.5 }, days: semana, pool, paid: [] });
    expect(half.rows[0].points).toBe(0);
  });
  test("quien no recibe propina tiene 0 puntos", () => expect(solo({ gets_tips: false, tip_offset: 3 }, 7).puntos).toEqual({ a: 0 }));
  test("rest 1/6 con una falta da 5.83 dias", () => {
    const missing = { points: pts("a", 7), expected: () => true };
    const { rows } = payRows({ ...missing, points: { ...missing.points, [pointKey("a", semana[0])]: 0 }, people: [person("a")], days: semana, pool, paid: [], rest: 1 / 6 });
    expect(rows[0].days).toBe(5.83);
  });
  test("pagado con 7 dias y ahora 5.83: now no es null y lo pagado manda", () => {
    const pts6 = { ...pts("a", 7), [pointKey("a", semana[0])]: 0 };
    const { rows } = payRows({ expected: () => true, people: [person("a")], points: pts6, days: semana, pool: 0, paid: [{ staff_id: "a", dias: 7, puntos: 7, nomina: 3750, propina: 0 }], rest: 1 / 6 });
    expect(rows[0].now).not.toBeNull();
    expect(rows[0].nomina).toBe(3750);
  });
});

describe("semana en curso", () => {
  const prevSemana = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07", "2026-11-08"];
  test("prevElapsed: solo los mismos dias transcurridos en la semana en curso", () => {
    expect(prevElapsed(semana, prevSemana, "2026-11-11")).toEqual(prevSemana.slice(0, 3));
    expect(prevElapsed(semana, prevSemana, "2026-11-20")).toEqual(prevSemana); // semana pasada: completa
  });
  test("defaultWeek: lunes cerrado abre la semana anterior", () => {
    const lunesCerrado = (d: string) => d === "2026-11-09";
    expect(defaultWeek("2026-11-09", "2026-11-09", lunesCerrado)).toBe("2026-11-02");
    expect(defaultWeek("2026-11-09", "2026-11-10", lunesCerrado)).toBe("2026-11-09");
  });
});

describe("payTotals", () => {
  test("suma pagado tal cual y lo calculado", () => {
    const base = { points: 0, now: null };
    const rows: PayRow[] = [
      { ...base, person: person("a"), days: 5, nomina: 100, propina: 10, propinaHoy: 10, total: 110, paid: { staff_id: "a", dias: 5, puntos: 0, nomina: 100, propina: 10 } },
      { ...base, person: person("b"), days: 5, nomina: 200, propina: 20, propinaHoy: 20, total: 220, paid: null },
    ];
    expect(payTotals(rows)).toEqual({ nomina: 300, propina: 30, total: 330, paid: 1, payable: 2, propinaPaid: 0, propinaPayable: 2, signed: 0, propinaSigned: 0 });
  });
  test("cuenta los recibos firmados", () => {
    const paid = (id: string, signed_at: string | null) => ({ staff_id: id, dias: 5, puntos: 0, nomina: 100, propina: 0, signed_at });
    const row = (id: string, p: ReturnType<typeof paid> | null): PayRow => ({ person: person(id), days: 5, points: 0, nomina: 100, propina: 0, propinaHoy: 0, total: 100, paid: p, now: null });
    const rows = [row("a", paid("a", "2026-11-16T16:42:00Z")), row("b", paid("b", null)), row("c", null)];
    expect(payTotals(rows).signed).toBe(1);
  });
  test("nómina firmada y las dos firmadas: signed 2, propinaSigned 1", () => {
    const paid = (id: string, propina_signed_at: string | null) => ({ staff_id: id, dias: 5, puntos: 0, nomina: 100, propina: 0, signed_at: "2026-11-16T16:42:00Z", propina_signed_at });
    const row = (id: string, p: ReturnType<typeof paid>): PayRow => ({ person: person(id), days: 5, points: 0, nomina: 100, propina: 0, propinaHoy: 0, total: 100, paid: p, now: null });
    const t = payTotals([row("a", paid("a", null)), row("b", paid("b", "2026-11-18T09:10:00Z"))]);
    expect([t.signed, t.propinaSigned]).toEqual([2, 1]);
  });
  test("textos de firmadas", () => {
    expect(firmadasTexto(3, 2)).toBe("3 nóminas firmadas · 2 propinas firmadas");
    expect(firmadasTexto(1, 1)).toBe("1 nómina firmada · 1 propina firmada");
  });
});

describe("secciones", () => {
  test("sectionToOpen", () => {
    expect(sectionToOpen({ venta: "ref", asistencia: "ok", pagado: "down" })).toBe("venta");
    expect(sectionToOpen({ venta: "ok", asistencia: "none", pagado: "ok" })).toBe("pagar");
  });
  test("sectionFromParams", () => {
    expect(sectionFromParams({ tab: "nomina" })).toBe("pagar");
    expect(sectionFromParams({ tab: "propinas" })).toBe("asistencia");
    expect(sectionFromParams({ tab: "ventas" })).toBe("venta");
    expect(sectionFromParams({ seccion: "pagar" })).toBe("pagar");
    expect(sectionFromParams({ seccion: "reporte" })).toBe("reporte");
    expect(sectionFromParams({ seccion: "x" })).toBeNull();
    expect(sectionFromParams({})).toBeNull();
  });
});

describe("payRows: dinero exacto", () => {
  const e = (puntos: number[], extra: object = {}) =>
    payRows({
      expected: Object.assign((_: string, d: string) => d !== semana[0], { turnos: () => 6 }), rest: 1 / 6, pool: 0, paid: [], days: semana,
      people: [person("a", { weekly_salary: 3500, gets_tips: false })], points: Object.fromEntries(puntos.map((p, i) => [pointKey("a", semana[i]), p])), ...extra,
    }).rows[0];
  test("semana completa", () => expect(e([0, 1, 1, 1, 1, 1, 1])).toMatchObject({ days: 7, nomina: 3500 }));
  test("una falta", () => expect(e([0, 0, 1, 1, 1, 1, 1])).toMatchObject({ days: 5.83, nomina: 2916.67 }));
  test("un medio turno", () => expect(e([0, 0.5, 1, 1, 1, 1, 1])).toMatchObject({ days: 6.42, nomina: 3208.33 }));
  test("dos faltas", () => expect(e([0, 0, 0, 1, 1, 1, 1])).toMatchObject({ days: 4.67, nomina: 2333.33 }));
  test("numero fijo del dueño", () => expect(e([0, 0, 1, 1, 1, 1, 1], { fijo: { a: 6.5 } })).toMatchObject({ nomina: 3250 }));
});

describe("equipo y pdf", () => {
  test("defaultSalary", () => {
    const staff = [person("a"), person("b"), person("c", { weekly_salary: 4000 })];
    expect(defaultSalary(staff, "sala")).toBe(3750);
    expect(defaultSalary(staff, "cocina")).toBeNull();
  });
  test("defaultSalary ignora pago fijo y bajas", () => {
    const staff = [
      person("e1", { area: "cocina", weekly_salary: 0, fixed_weekly: 3000 }),
      person("e2", { area: "cocina", weekly_salary: 0, fixed_weekly: 2500 }),
      person("c", { area: "cocina", weekly_salary: 3000 }),
      person("x1", { area: "cocina", weekly_salary: 2250, active: false }),
      person("x2", { area: "cocina", weekly_salary: 2250, active: false }),
    ];
    expect(defaultSalary(staff, "cocina")).toBe(3000);
    expect(defaultSalary([staff[0]], "cocina")).toBeNull();
  });
  test("nominaFileName", () => {
    expect(nominaFileName("Olaf Osteria", "2026-11-09")).toBe("Nomina_Olaf_Osteria_9_Noviembre_2026.pdf");
    expect(nominaFileName("Olaf Osteria", "2026-11-09", "Recibos")).toBe("Recibos_Olaf_Osteria_9_Noviembre_2026.pdf");
  });
});

describe("payRows con número fijo: lo que Andrés escribe queda tal cual (llamada del 3 dic)", () => {
  // Vino martes y miércoles de una semana de 7 turnos: el cálculo va en 2.
  const pts = { [pointKey("a", semana[1])]: 1, [pointKey("a", semana[2])]: 1 };
  const base = { people: [person("a")], points: pts, days: semana, pool: 700, paid: [], expected: () => true };
  test("sin fijo sigue el cálculo y el ±", () => {
    expect(payRows({ ...base, ajuste: { a: 1 } }).asistencias.a).toBe(3); // 7 − 5 faltas + 1
  });
  test("asistencias fijas: no se mueven con el cálculo ni con el ±", () => {
    const r = payRows({ ...base, ajuste: { a: 1 }, fijo: { a: 6 } });
    expect(r.asistencias.a).toBe(6);
    expect(r.rows[0].nomina).toBe(3214.29); // 3750 ÷ 7 × 6
    expect(r.puntos.a).toBe(6); // los puntos salen de las asistencias fijas
  });
  test("0 fijo es un valor (no paga), no 'sin fijar'", () => {
    const r = payRows({ ...base, fijo: { a: 0 } });
    expect([r.asistencias.a, r.rows.length]).toEqual([0, 0]);
  });
  test("puntos de propina fijos: mandan sobre asistencias, puntos fijos de la persona y ajuste", () => {
    const r = payRows({ ...base, people: [person("a", { tip_offset: -1 })], tipAjuste: { a: 2 }, tipFijo: { a: 3 } });
    expect(r.puntos.a).toBe(3);
    expect(r.totalPoints).toBe(3);
  });
  test("pago fijo semanal no usa asistencias: un número fijo de antes no le cambia el pago ni los puntos", () => {
    // Trabajó 2 días y quedó un fijo de 0 de cuando cobraba por asistencia: sigue cobrando su pago fijo.
    const r = payRows({ ...base, people: [person("a", { fixed_weekly: 1500 })], fijo: { a: 0 }, tipFijo: { a: 10 } });
    expect([r.rows[0].nomina, r.asistencias.a, r.puntos.a]).toEqual([1500, 2, 2]);
  });
  test("quien no recibe propina sigue en 0 puntos aunque tenga fijo", () => {
    expect(payRows({ ...base, people: [person("a", { gets_tips: false })], tipFijo: { a: 3 } }).puntos.a).toBe(0);
  });
});

describe("bolsaLine", () => {
  const base = { tipPct: 0.1, ingreso: 10000, gross: 1000, deductions: 0, net: 1000, totalPoints: 10, pointValue: 100 };
  test("sin descuentos no los menciona", () => {
    expect(bolsaLine(base)).not.toContain("descuentos");
  });
  test("con descuentos muestra bruta, descuentos y neta", () => {
    const t = bolsaLine({ ...base, deductions: 400, net: 600 });
    expect(t).toContain("= $1,000.00 − descuentos $400.00 = $600.00 · 10 puntos");
  });
  test("con comisión muestra la cuenta de Andrés completa", () => {
    expect(bolsaLine({ tipPct: 0.12, fee: 0.0249, ingreso: 100000, gross: 11701.2, deductions: 0, net: 11701.2, totalPoints: 28, pointValue: 417.9 })).toBe(
      "Bolsa 12% de $97,510.00 (ingreso $100,000.00 − 2.49% de comisión) = $11,701.20 · 28 puntos · $417.90 el punto",
    );
  });
  test("pagoSemana: la bolsa sale del ingreso con propinas menos la comisión", () => {
    const sales = [{ day: semana[1], cash: 0, cash_tips: 0, debit: 3950, credit: 6190, debit_tips: 395, credit_tips: 700.55 }];
    const s = pagoSemana({ staff: [], sales, points: {}, shifts: [], paid: [], ajuste: {}, tipAjuste: {}, deductions: [], days: semana, today: semana[6], closed: () => false, tipPct: 0.12, rest: 0, fee: 0.0249 });
    expect(s.pool).toBe(1314.69); // 11,235.55 × 0.9751 × 0.12
  });
});

describe("payTotals propina", () => {
  const row = (id: string, propina: number, paid: Paid | null): PayRow => ({ person: person(id), days: 5, points: 5, nomina: 100, propina, propinaHoy: propina, total: 100 + propina, paid, now: null });
  const p = (id: string, propina: number, at?: string): Paid => ({ staff_id: id, dias: 5, puntos: 5, nomina: 100, propina, propina_paid_at: at });
  test("cuenta propinas por pagar y pagadas", () => {
    const t = payTotals([row("a", 100, null), row("b", 50, p("b", 50, "2026-11-17T10:00:00Z")), row("c", 0, p("c", 0, "2026-11-17T10:00:00Z"))]);
    expect(t).toMatchObject({ propinaPayable: 2, propinaPaid: 1 });
  });
});

describe("pagoSemana, pagoNomina y pagoPropina", () => {
  // Datos de una semana con de todo: lunes cerrado, pago fijo, ajuste, descuento, un pagado y venta faltante.
  const staff = [person("a", { tip_offset: 1 }), person("b", { area: "cocina", weekly_salary: 3000 }), person("e", { fixed_weekly: 2500, gets_tips: false, weekly_salary: 0 }), person("x", { active: false })];
  const ventas = [sale("2026-11-10", 20000), { ...sale("2026-11-11", 18000), debit: 4000, credit: 1500 }, sale("2026-11-12", 0)];
  const points = { [pointKey("a", semana[1])]: 1, [pointKey("a", semana[2])]: 0.5, [pointKey("b", semana[1])]: 1, [pointKey("e", semana[2])]: 1 };
  const shifts = [{ staff_id: "a", day: semana[1] }, { staff_id: "a", day: semana[2] }, { staff_id: "a", day: semana[3] }];
  const paid: Paid[] = [{ staff_id: "e", dias: 1, puntos: 0, nomina: 2500, propina: 0, propina_paid_at: "2026-11-15T10:00:00Z" }];
  const closed = (d: string) => d === semana[0];
  const datos = { staff, sales: ventas, points, shifts, paid, ajuste: { b: 0.5 }, tipAjuste: { a: 1 }, deductions: [150], days: semana, today: "2026-11-12", closed, tipPct: 0.05, rest: 1 / 6 };

  test("da lo mismo que arma Finanzas (finanzas-board) con los mismos datos", () => {
    // Copia del armado de finanzas-board: venta → bolsa neta → personas → esperado → payRows.
    const ventasPorDia = Object.fromEntries(ventas.map((s) => [s.day, s]));
    const weekSale = weekTotals(semana.map((d) => ventasPorDia[d] ?? sale(d, 0))).total;
    const pool = netPool(tipPool(weekSale, 0.05), [150]);
    const pantalla = payRows({
      people: weekPeople(staff, points, semana, paid.map((p) => p.staff_id)), points, days: semana, pool, paid,
      expected: expectedDays(shifts, (d) => !closed(d), "2026-11-12"), ajuste: { b: 0.5 }, rest: 1 / 6, tipAjuste: { a: 1 },
    });
    expect(pagoSemana(datos)).toEqual({ pool, ...pantalla });
    expect(pool).toBe(2025);
  });

  test("pagoNomina guarda lo de la fila; quien no lleva puntos de propina queda con la propina pagada", () => {
    const { rows, pool, totalPoints } = pagoSemana(datos);
    const a = rows.find((r) => r.person.id === "a")!;
    expect(pagoNomina(a, pool, totalPoints, "T")).toEqual({
      staff_id: "a", dias: a.days, puntos: a.points, nomina: a.nomina, propina: a.propina,
      sueldo_semanal: 3750, pago_fijo: false, bolsa: pool, puntos_total: totalPoints, propina_paid_at: null,
    });
    expect(pagoNomina({ ...a, propina: 0, points: 0 }, pool, totalPoints, "T").propina_paid_at).toBe("T");
    // Con puntos y la bolsa todavía en $0 (aún no entra la venta) se deja abierta: antes quedaba sellada en $0 y sin casilla.
    expect(a.points).toBeGreaterThan(0);
    expect(pagoNomina({ ...a, propina: 0 }, pool, totalPoints, "T").propina_paid_at).toBeNull();
  });

  test("pagoPropina congela la propina de hoy", () => {
    const { rows, pool, totalPoints } = pagoSemana(datos);
    const a = { ...rows.find((r) => r.person.id === "a")!, propina: 1, propinaHoy: 777 };
    expect(pagoPropina(a, pool, totalPoints, "T")).toEqual({ propina: 777, bolsa: pool, puntos: a.points, puntos_total: totalPoints, propina_paid_at: "T" });
  });
});
