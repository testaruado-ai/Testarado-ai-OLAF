import { describe, expect, it } from "vitest";
import { weekDays } from "@/lib/reglas/semana";
import { payRows } from "../cierre";
import { conFirmas, desglose, firmadoTexto, fromMisRecibos, fromPayRow, recibiTexto, rfcValido, type ReciboData } from "../recibo";
import type { Person } from "../types";

const person: Person = { id: "a", name: "Ana", area: "sala", monthly_salary: 15000, fixed_weekly: null, gets_tips: true, active: true, user_id: null, tip_offset: 0 };
const days = weekDays("2026-11-09");
const points = Object.fromEntries(days.slice(1).map((d) => [`a|${d}`, 1]));
const ctx = (totalPoints: number) => ({ week: "2026-11-09", days, points, pool: 7000, totalPoints, expected: () => true });
const paid = { staff_id: "a", dias: 6, puntos: 6, nomina: 3214.28, propina: 7000, propina_paid_at: "2026-11-17T10:00:00Z" };

describe("fromPayRow", () => {
  it("con pago congelado usa lo congelado y la firma", () => {
    const { rows, totalPoints } = payRows({ expected: () => true, people: [person], points, days, pool: 7000, paid: [{ ...paid, sueldo_mensual: 9000, pago_fijo: false, bolsa: 13000, puntos_total: 40, signed_at: "2026-11-16T16:42:00Z", signed_name: "Ana P" }] });
    const r = fromPayRow(rows[0], ctx(totalPoints));
    expect(r).toMatchObject({ sueldoMensual: 9000, bolsa: 13000, puntosTotal: 40, pagoFijo: false, firma: { nombre: "Ana P", fecha: "2026-11-16T16:42:00Z" } });
    expect(r.asistencia).toHaveLength(6);
  });
  it("sin pago usa lo actual", () => {
    const { rows, totalPoints } = payRows({ expected: () => true, people: [person], points, days, pool: 7000, paid: [] });
    const r = fromPayRow(rows[0], ctx(totalPoints));
    expect(r).toMatchObject({ sueldoMensual: 15000, bolsa: 7000, puntosTotal: 6, pagoFijo: false, firma: null, nombre: "Ana", total: rows[0].total });
  });
  it("con now la asistencia es null", () => {
    const { rows, totalPoints } = payRows({ expected: () => true, people: [person], points, days, pool: 7000, paid: [{ ...paid, dias: 5, puntos: 5, nomina: 100, propina: 100 }] });
    expect(rows[0].now).not.toBeNull();
    expect(fromPayRow(rows[0], ctx(totalPoints)).asistencia).toBeNull();
  });
  it("con la semana en curso no explica 'Tu semana': los días que faltan no son faltas", () => {
    const { rows, totalPoints } = payRows({ expected: () => true, people: [person], points, days, pool: 7000, paid: [] });
    const r = fromPayRow(rows[0], { ...ctx(totalPoints), enCurso: true });
    expect([r.asistencia, r.turnos]).toEqual([null, null]);
    expect(desglose(r).detalle).toBeNull();
  });
  it("el recibo lleva el nombre completo (0054)", () => {
    const conApellidos = { ...person, apellido_paterno: "Pérez", apellido_materno: "López" };
    const { rows, totalPoints } = payRows({ expected: () => true, people: [conApellidos], points, days, pool: 7000, paid: [] });
    expect(fromPayRow(rows[0], ctx(totalPoints)).nombre).toBe("Ana Pérez López");
  });
});

// Lunes cerrado: el empleado no ve su horario, asi que sus turnos son los dias abiertos.
const abierto = (d: string) => d !== "2026-11-09";
const fila = { id: "x", week: "2026-11-09", nomina: 1, propina: 1, sueldo_mensual: 10000, pago_fijo: false, bolsa: 100, puntos_total: 10, signed_at: null, signed_name: null, staff_name: "Ana", staff_area: null };
// Falta el martes, medio turno el domingo: 7 - 1 - 1/2 = 5.5.
const lista = ["2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14"].map((day) => ({ day, points: 1 })).concat({ day: "2026-11-15", points: 0.5 });

describe("fromMisRecibos", () => {
  it("con puntos distintos a las asistencias sigue mostrando Tu semana", () => {
    const r = fromMisRecibos({ ...fila, dias: "5.5", puntos: "4.5", asistencia: lista }, abierto);
    expect(r.asistencia).not.toBeNull();
  });
  it("con descanso 1/6 el recibo cuadra y explica la falta", () => {
    // Falta martes, medio domingo: 7 - 7/6 - 7/12 = 5.25
    const r = fromMisRecibos({ ...fila, dias: "5.25", puntos: "5.25", asistencia: lista }, abierto, 1 / 6);
    expect(r.asistencia).not.toBeNull();
    expect(desglose(r).detalle).toBe("De 7: faltaste el mar 10 (−1 y 1/6 del descanso), medio turno el dom 15 (−½ y 1/12 del descanso).");
  });
  it("pasa los textos numericos a numeros", () => {
    const r = fromMisRecibos({ ...fila, dias: "6", puntos: "5.5", nomina: "3214.28", propina: "100.5", sueldo_mensual: "9000", bolsa: "13000", puntos_total: "40", asistencia: [] }, abierto);
    expect(r).toMatchObject({ dias: 6, puntos: 5.5, nomina: 3214.28, propina: 100.5, total: 3314.78, sueldoMensual: 9000, bolsa: 13000, puntosTotal: 40, firma: null, nombre: "Ana" });
  });
  it("cuadra con la regla de 7: trae su semana y sus turnos", () => {
    const r = fromMisRecibos({ ...fila, dias: "5.5", puntos: "5.5", asistencia: lista }, abierto);
    expect(r.asistencia).toHaveLength(5);
    expect(r.turnos).toHaveLength(6);
  });
  it("sin turnos en la fila y otro descanso a media semana: no cuadra con los dias abiertos, sin semana", () => {
    const edras = ["2026-11-10", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"].map((day) => ({ day, points: 1 }));
    const r = fromMisRecibos({ ...fila, dias: 7, puntos: 7, asistencia: edras }, abierto);
    expect(r).toMatchObject({ asistencia: null, turnos: null, dias: 7 });
  });
  it("con sus turnos reales (0014) el otro descanso si cuadra", () => {
    const edras = ["2026-11-10", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"];
    const r = fromMisRecibos({ ...fila, dias: 7, puntos: 7, asistencia: edras.map((day) => ({ day, points: 1 })), turnos: edras, ajuste: 0 }, abierto);
    expect(r.turnos).toEqual(edras);
    expect(r.asistencia).toHaveLength(5);
  });
  it("con el ajuste del dueño cuadra: 5.5 - 2 = 3.5", () => {
    const r = fromMisRecibos({ ...fila, dias: 3.5, puntos: 3.5, asistencia: lista, ajuste: "-2" }, abierto);
    expect(r).toMatchObject({ ajuste: -2 });
    expect(r.asistencia).toHaveLength(5);
  });
  it("pago de antes de la regla de 7 (conteo de dias): sin semana", () =>
    expect(fromMisRecibos({ ...fila, dias: 5, puntos: 4.5, asistencia: lista }, abierto).asistencia).toBeNull());
  it("pago fijo: cuenta solo lo que vino", () => {
    const finde = ["2026-11-14", "2026-11-15"].map((day) => ({ day, points: 1 }));
    expect(fromMisRecibos({ ...fila, pago_fijo: true, dias: 2, puntos: 0, asistencia: finde }, abierto).asistencia).toHaveLength(2);
  });
});

describe("propina oculta hasta que se paga", () => {
  const oculta = { ...fila, nomina: 2000, propina: null, bolsa: null, puntos_total: null, propina_pagada: false, dias: 7, puntos: 7, asistencia: [] };
  it("sin pagar: propina 0, total = nomina, nada de propina en el desglose", () => {
    const r = fromMisRecibos(oculta, abierto);
    expect(r).toMatchObject({ propinaPagada: false, propina: 0, total: 2000 });
    expect(desglose(r)).toMatchObject({ propina: null, suma: null });
  });
  it("pagada: suma la propina", () => {
    expect(fromMisRecibos({ ...oculta, propina: 300, bolsa: 100, puntos_total: 10, propina_pagada: true }, abierto)).toMatchObject({ propinaPagada: true, propina: 300, total: 2300 });
  });
  it("fila vieja sin propina_pagada cuenta como pagada", () => {
    expect(fromMisRecibos({ ...oculta, propina: 300, propina_pagada: undefined }, abierto).propinaPagada).toBe(true);
  });
  it("fromPayRow siempre pagada", () => {
    const { rows, totalPoints } = payRows({ expected: () => true, people: [person], points, days, pool: 7000, paid: [] });
    expect(fromPayRow(rows[0], ctx(totalPoints)).propinaPagada).toBe(true);
  });
});

describe("firmadoTexto", () => {
  it("usa la hora de Ciudad de Mexico", () => {
    expect(firmadoTexto("2026-11-16T16:42:00Z")).toBe("Firmado electrónicamente el 16 nov 2026, 10:42");
  });
  it("medianoche local es 00, no 24", () => {
    expect(firmadoTexto("2026-11-16T06:05:00Z")).toBe("Firmado electrónicamente el 16 nov 2026, 00:05");
  });
});

describe("desglose", () => {
  const semana = ["2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"];
  const base = {
    id: "x", nombre: "Alma", area: "cocina", week: "2026-11-09", dias: 5.5, puntos: 5.5, nomina: 1964.29, propina: 1119.34, total: 3083.63,
    sueldoMensual: 10000, pagoFijo: false, bolsa: 13929.6, puntosTotal: 56, propinaPagada: true, firma: null, asistencia: lista, turnos: semana, ajuste: 0,
  };

  it("explica asistencias, sueldo y propina en frases", () => {
    const d = desglose(base);
    expect(d.semana?.map((x) => x.estado)).toEqual(["descanso", "falta", "completo", "completo", "completo", "completo", "medio"]);
    expect(d.asistencias).toBe("Asistencias de la semana: 5.5");
    expect(d.detalle).toBe("De 7: faltaste el mar 10 (−1), medio turno el dom 15 (−½).");
    expect(d.sueldo).toEqual(["Tu sueldo semanal es de $2,500.00 (7 asistencias).", "Cada asistencia vale $357.14; el medio turno, la mitad."]);
    expect(d.propina).toEqual([
      "Juntaste 5.5 puntos, uno por asistencia.",
      "Cada punto valió $248.74.",
      "La bolsa de la semana fue de $13,929.60, repartida entre los 56 puntos de todo el equipo.",
    ]);
    expect(d.suma).toBe("Sueldo $1,964.29 + Propina $1,119.34");
  });

  it("semana completa: el descanso se paga", () => {
    const d = desglose({ ...base, dias: 7, asistencia: semana.map((day) => ({ day, points: 1 })) });
    expect(d.detalle).toBe("Semana completa: 7. Tu descanso se paga.");
  });

  it("dia de mas sin turno suma", () => {
    const d = desglose({ ...base, turnos: semana.slice(1), asistencia: [{ day: semana[0], points: 0.5 }, ...semana.slice(1).map((day) => ({ day, points: 1 }))] });
    expect(d.detalle).toBe("De 7: día de más el mar 10 (+½).");
  });

  it("pago fijo sin propina; sin turnos no hay semana", () => {
    const d = desglose({ ...base, pagoFijo: true, propina: 0, puntos: 0, dias: 1, asistencia: null, turnos: null });
    expect(d.sueldo).toEqual(["Pago fijo de la semana."]);
    expect(d.propina).toBeNull();
    expect(d.suma).toBeNull();
    expect(d.semana).toBeNull();
    expect(d.detalle).toBeNull();
    expect(d.asistencias).toBe("Trabajaste 1 día");
  });

  it("el ajuste del dueño se explica", () => {
    const d = desglose({ ...base, dias: 3.5, ajuste: -2 });
    expect(d.detalle).toBe("De 7: faltaste el mar 10 (−1), medio turno el dom 15 (−½), ajuste (−2).");
  });

  it("un punto en singular", () => {
    expect(desglose({ ...base, puntos: 1, dias: 1 }).propina?.[0]).toBe("Juntaste 1 punto, uno por asistencia.");
  });

  it("con ajuste de propina, los puntos no son las asistencias", () => {
    expect(desglose({ ...base, puntos: 4.5 }).propina?.[0]).toBe("Juntaste 4.5 puntos: 5.5 asistencias y −1 de ajuste de propina.");
    expect(desglose({ ...base, puntos: 7.5 }).propina?.[0]).toBe("Juntaste 7.5 puntos: 5.5 asistencias y +2 de ajuste de propina.");
  });
});

describe("firma dibujada", () => {
  it("la ruta del PNG llega al recibo desde mis_recibos y desde el pago", () => {
    const firmado = { ...fila, dias: 7, puntos: 7, asistencia: [], signed_at: "2026-11-16T16:42:00Z", signed_name: "Ana P" };
    expect(fromMisRecibos({ ...firmado, signed_firma: "r/u/f.png" }, abierto).firma).toEqual({ nombre: "Ana P", fecha: "2026-11-16T16:42:00Z", ruta: "r/u/f.png" });
    expect(fromMisRecibos(firmado, abierto).firma?.ruta).toBeNull(); // recibo viejo: nombre en cursiva
    const { rows, totalPoints } = payRows({ expected: () => true, people: [person], points, days, pool: 7000, paid: [{ ...paid, signed_at: "2026-11-16T16:42:00Z", signed_name: "Ana P", signed_firma: "r/u/f.png" }] });
    expect(fromPayRow(rows[0], ctx(totalPoints)).firma?.ruta).toBe("r/u/f.png");
  });

  it("conFirmas pone la liga firmada solo a los que tienen dibujo", async () => {
    const pedidas: string[][] = [];
    const supabase = { storage: { from: () => ({ createSignedUrls: async (rutas: string[]) => (pedidas.push(rutas), { data: rutas.map((p) => ({ path: p, signedUrl: `https://x/${p}`, error: null })), error: null }) }) } };
    const r = { id: "1", firma: { nombre: "Ana P", fecha: "2026-11-16T16:42:00Z", ruta: "r/u/f.png" } } as ReciboData;
    const viejo = { id: "2", firma: { nombre: "Ana P", fecha: "2026-11-16T16:42:00Z", ruta: null } } as ReciboData;
    const out = await conFirmas(supabase as never, [r, viejo, { id: "3", firma: null } as ReciboData]);
    expect(out.map((x) => x.firma?.url)).toEqual(["https://x/r/u/f.png", undefined, undefined]);
    expect(pedidas).toEqual([["r/u/f.png"]]);
    expect(await conFirmas(supabase as never, [viejo])).toEqual([viejo]);
    expect(pedidas).toHaveLength(1); // sin dibujos no se pide nada
  });
});

describe("razón social y RFC", () => {
  const r = { total: 3083.63, propina: 1119.34 } as ReciboData;
  const when = "semana del 9 al 15 nov 2026";
  it("con datos fiscales, el Recibí los usa", () => {
    const f = { razon_social: "Olaf Osteria SA de CV", rfc: "OOS201015AB1" };
    expect(recibiTexto(r, "Olaf Osteria", when, f)).toBe("Recibí de Olaf Osteria SA de CV (RFC OOS201015AB1) la cantidad de $3,083.63 por sueldo y propinas de la semana del 9 al 15 nov 2026.");
  });
  it("sin datos fiscales queda como antes", () => {
    expect(recibiTexto({ ...r, propina: 0 }, "Olaf Osteria", when)).toBe("Recibí de Olaf Osteria la cantidad de $3,083.63 por sueldo de la semana del 9 al 15 nov 2026.");
    expect(recibiTexto(r, "Olaf Osteria", when, {})).toBe(recibiTexto(r, "Olaf Osteria", when));
  });
  it("solo RFC: el nombre del restaurante con su RFC", () => {
    expect(recibiTexto(r, "Olaf Osteria", when, { rfc: "VADA800101XY9" })).toMatch(/^Recibí de Olaf Osteria \(RFC VADA800101XY9\) la cantidad/);
  });
  it("RFC de 12 (moral) o 13 (física), en mayúsculas", () => {
    for (const ok of ["OOS201015AB1", "VADA800101XY9", "ÑA&201015AB1", "MUÑO800101A12"]) expect(rfcValido(ok), ok).toBe(true);
    for (const mal of ["", "oos201015ab1", "OOS20101AB1", "OOS2010151AB12", "OO201015AB1", "OOSX201015AB12", "OOS201015AB-", "OOS 201015AB1"]) expect(rfcValido(mal), mal).toBe(false);
  });
});

describe("fromMisRecibos pagado a media semana", () => {
  // Lunes cerrado, vino martes, miércoles y jueves: 3 × 7/6 = 3.5; se pagó el jueves.
  const tres = ["2026-11-10", "2026-11-11", "2026-11-12"].map((day) => ({ day, points: 1 }));
  const pagado = { ...fila, dias: "3.5", puntos: "3.5", asistencia: tres };
  it("con la semana en curso no muestra 'Tu semana' (viernes y sábado no son faltas todavía)", () => {
    expect(fromMisRecibos(pagado, abierto, 1 / 6, "2026-11-13").asistencia).toBeNull();
  });
  it("con la semana cerrada sí, y las faltas son reales", () => {
    const r = fromMisRecibos(pagado, abierto, 1 / 6, "2026-11-15");
    expect(r.asistencia).toHaveLength(3);
    expect(desglose(r).detalle).toContain("faltaste el vie 13");
  });
});
