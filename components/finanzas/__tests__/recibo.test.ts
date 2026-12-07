import { describe, expect, it } from "vitest";
import { weekDays } from "@/lib/reglas/semana";
import { payRows } from "../cierre";
import { claveRecibo, conFirmas, conFirmasLocales, firmadoTexto, fromMisRecibos, fromPayRow, recibiTexto, rfcValido, semanaDe, type ReciboData } from "../recibo";
import type { Person } from "../types";

const person: Person = { id: "a", name: "Ana", area: "sala", weekly_salary: 3750, fixed_weekly: null, gets_tips: true, active: true, user_id: null, tip_offset: 0 };
const days = weekDays("2026-11-09");
const points = Object.fromEntries(days.slice(1).map((d) => [`a|${d}`, 1]));
const ctx = { week: "2026-11-09", days, points, expected: () => true };
const paid = { staff_id: "a", dias: 6, puntos: 6, nomina: 3214.28, propina: 7000, propina_paid_at: "2026-11-17T10:00:00Z" };

describe("fromPayRow", () => {
  const firmado = { sueldo_semanal: 2250, pago_fijo: false, bolsa: 13000, puntos_total: 40, signed_at: "2026-11-16T16:42:00Z", signed_name: "Ana P", propina_signed_at: "2026-11-18T16:00:00Z", propina_signed_name: "Ana Propina", propina_signed_firma: "r/u/p.png" };
  it("nómina: el monto es la nómina del pago y la firma es la de la nómina", () => {
    const { rows } = payRows({ expected: () => true, people: [person], points, days, pool: 7000, paid: [{ ...paid, ...firmado }] });
    const r = fromPayRow(rows[0], ctx, "nomina");
    expect(r).toMatchObject({ id: "a", tipo: "nomina", monto: rows[0].nomina, pagoFijo: false, firma: { nombre: "Ana P", fecha: "2026-11-16T16:42:00Z" } });
    expect(r.asistencia).toHaveLength(6);
  });
  it("propina: el monto es la propina de la fila y la firma es la de la propina", () => {
    const { rows } = payRows({ expected: () => true, people: [person], points, days, pool: 7000, paid: [{ ...paid, ...firmado }] });
    expect(fromPayRow(rows[0], ctx, "propina")).toMatchObject({ id: "a", tipo: "propina", monto: rows[0].propina, firma: { nombre: "Ana Propina", fecha: "2026-11-18T16:00:00Z", ruta: "r/u/p.png" } });
  });
  it("sin pago usa lo actual y sin firma", () => {
    const { rows } = payRows({ expected: () => true, people: [person], points, days, pool: 7000, paid: [] });
    expect(fromPayRow(rows[0], ctx, "nomina")).toMatchObject({ pagoFijo: false, firma: null, nombre: "Ana", monto: rows[0].nomina });
  });
  it("con now la asistencia es null", () => {
    const { rows } = payRows({ expected: () => true, people: [person], points, days, pool: 7000, paid: [{ ...paid, dias: 5, puntos: 5, nomina: 100, propina: 100 }] });
    expect(rows[0].now).not.toBeNull();
    expect(fromPayRow(rows[0], ctx, "nomina").asistencia).toBeNull();
  });
  it("con la semana en curso no explica 'Tu semana': los días que faltan no son faltas", () => {
    const { rows } = payRows({ expected: () => true, people: [person], points, days, pool: 7000, paid: [] });
    const r = fromPayRow(rows[0], { ...ctx, enCurso: true }, "nomina");
    expect([r.asistencia, r.turnos]).toEqual([null, null]);
    expect(semanaDe(r)).toBeNull();
  });
  it("el recibo lleva el nombre completo (0054)", () => {
    const conApellidos = { ...person, apellido_paterno: "Pérez", apellido_materno: "López" };
    const { rows } = payRows({ expected: () => true, people: [conApellidos], points, days, pool: 7000, paid: [] });
    expect(fromPayRow(rows[0], ctx, "nomina").nombre).toBe("Ana Pérez López");
  });
});

// Lunes cerrado: el empleado no ve su horario, asi que sus turnos son los dias abiertos.
const abierto = (d: string) => d !== "2026-11-09";
const fila = { id: "x", week: "2026-11-09", nomina: 1, propina: 1, pago_fijo: false, signed_at: null, signed_name: null, staff_name: "Ana", staff_area: null };
const nom = (...a: Parameters<typeof fromMisRecibos>) => fromMisRecibos(...a)[0]; // el recibo de nómina siempre viene primero
// Falta el martes, medio turno el domingo: 7 - 1 - 1/2 = 5.5.
const lista = ["2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14"].map((day) => ({ day, points: 1 })).concat({ day: "2026-11-15", points: 0.5 });

describe("fromMisRecibos", () => {
  it("con puntos distintos a las asistencias sigue mostrando Tu semana", () => {
    const r = nom({ ...fila, dias: "5.5", asistencia: lista }, abierto);
    expect(r.asistencia).not.toBeNull();
  });
  it("con descanso 1/6 el recibo cuadra y explica la falta", () => {
    // Falta martes, medio domingo: 7 - 7/6 - 7/12 = 5.25
    const r = nom({ ...fila, dias: "5.25", asistencia: lista }, abierto, 1 / 6);
    expect(r.asistencia).not.toBeNull();
    expect(semanaDe(r)?.map((x) => x.estado)).toEqual(["descanso", "falta", "completo", "completo", "completo", "completo", "medio"]);
  });
  it("pasa los textos numericos a numeros", () => {
    const r = nom({ ...fila, dias: "6", nomina: "3214.28", propina: "100.5", asistencia: [] }, abierto);
    expect(r).toMatchObject({ tipo: "nomina", monto: 3214.28, firma: null, nombre: "Ana" });
  });
  it("cuadra con la regla de 7: trae su semana y sus turnos", () => {
    const r = nom({ ...fila, dias: "5.5", asistencia: lista }, abierto);
    expect(r.asistencia).toHaveLength(5);
    expect(r.turnos).toHaveLength(6);
  });
  it("sin turnos en la fila y otro descanso a media semana: no cuadra con los dias abiertos, sin semana", () => {
    const edras = ["2026-11-10", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"].map((day) => ({ day, points: 1 }));
    const r = nom({ ...fila, dias: 7, asistencia: edras }, abierto);
    expect(r).toMatchObject({ asistencia: null, turnos: null });
  });
  it("con sus turnos reales (0014) el otro descanso si cuadra", () => {
    const edras = ["2026-11-10", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"];
    const r = nom({ ...fila, dias: 7, asistencia: edras.map((day) => ({ day, points: 1 })), turnos: edras, ajuste: 0 }, abierto);
    expect(r.turnos).toEqual(edras);
    expect(r.asistencia).toHaveLength(5);
  });
  it("con el ajuste del dueño cuadra: 5.5 - 2 = 3.5", () => {
    const r = nom({ ...fila, dias: 3.5, asistencia: lista, ajuste: "-2" }, abierto);
    expect(r.asistencia).toHaveLength(5);
  });
  it("pago de antes de la regla de 7 (conteo de dias): sin semana", () =>
    expect(nom({ ...fila, dias: 5, asistencia: lista }, abierto).asistencia).toBeNull());
  it("pago fijo: cuenta solo lo que vino", () => {
    const finde = ["2026-11-14", "2026-11-15"].map((day) => ({ day, points: 1 }));
    expect(nom({ ...fila, pago_fijo: true, dias: 2, asistencia: finde }, abierto).asistencia).toHaveLength(2);
  });
});

describe("dos recibos por semana", () => {
  const base = { ...fila, nomina: 2000, propina: null, dias: 7, asistencia: [] };
  it("propina sin pagar: un solo recibo, el de nómina", () => {
    expect(fromMisRecibos({ ...base, propina_pagada: false }, abierto)).toMatchObject([{ tipo: "nomina", monto: 2000 }]);
  });
  it("propina pagada: dos recibos, cada uno con su firma", () => {
    const r = fromMisRecibos({ ...base, propina: 100.5, propina_pagada: true, signed_at: "2026-11-16T16:42:00Z", signed_name: "Ana P", propina_signed_at: "2026-11-18T16:00:00Z", propina_signed_name: "Ana Q", propina_signed_firma: "r/u/p.png" }, abierto);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ tipo: "nomina", monto: 2000, firma: { nombre: "Ana P", fecha: "2026-11-16T16:42:00Z" } });
    expect(r[1]).toMatchObject({ tipo: "propina", monto: 100.5, firma: { nombre: "Ana Q", fecha: "2026-11-18T16:00:00Z", ruta: "r/u/p.png" } });
  });
  it("propina pagada pero en 0: un solo recibo", () => {
    expect(fromMisRecibos({ ...base, propina: 0, propina_pagada: true }, abierto)).toHaveLength(1);
  });
  it("claveRecibo distingue los dos de una misma persona", () => {
    expect(claveRecibo({ id: "x", tipo: "propina" })).toBe("x:propina");
    expect(claveRecibo({ id: "x", tipo: "nomina" })).toBe("x:nomina");
  });
});

describe("fromPayRow con lo congelado al firmar (0064)", () => {
  // Lo firmado: 3 turnos (mar, mié, jue) y faltó el martes: 3 × 7/3 − 1 = 6 asistencias.
  const turnos = ["2026-11-10", "2026-11-11", "2026-11-12"];
  const vivo = Object.fromEntries(["2026-11-10", "2026-11-12"].map((d) => [`a|${d}`, 1])); // hoy: la falta cayó el miércoles
  const snap = [{ day: "2026-11-11", points: 1 }, { day: "2026-11-12", points: 1 }]; // al firmar: faltó el martes
  const pagado = { staff_id: "a", dias: 6, puntos: 6, nomina: 3214.29, propina: 0, signed_at: "2026-11-16T16:42:00Z", signed_name: "Ana P", signed_asistencia: snap, signed_turnos: turnos, signed_ajuste: 0 };
  const ctx3 = { ...ctx, points: vivo, expected: (_: string, d: string) => turnos.includes(d) };
  const rowDe = (p: object) => payRows({ expected: ctx3.expected, people: [person], points: vivo, days, pool: 0, paid: [{ ...pagado, ...p }] }).rows[0];
  const estado = (r: ReturnType<typeof fromPayRow>, day: string) => semanaDe(r)?.find((x) => x.day === day)?.estado;
  it("firmado con foto: los días son los de la firma, no los de hoy", () => {
    const r = fromPayRow(rowDe({}), ctx3, "nomina");
    expect(estado(r, "2026-11-10")).toBe("falta");
    expect(estado(r, "2026-11-11")).toBe("completo");
  });
  it("firmado sin foto: usa lo de hoy como antes", () => {
    const r = fromPayRow(rowDe({ signed_asistencia: null, signed_turnos: null, signed_ajuste: null }), ctx3, "nomina");
    expect(estado(r, "2026-11-10")).toBe("completo");
    expect(estado(r, "2026-11-11")).toBe("falta");
  });
  it("sin firmar no lee la foto", () => {
    const r = fromPayRow(rowDe({ signed_at: null, signed_name: null }), ctx3, "nomina");
    expect(estado(r, "2026-11-10")).not.toBe("falta");
  });
  it("si la foto no cuadra con lo pagado, no se muestran días", () => {
    expect(semanaDe(fromPayRow(rowDe({ dias: 3 }), ctx3, "nomina"))).toBeNull();
  });
});

describe("conFirmasLocales", () => {
  const f = (nombre: string) => ({ nombre, fecha: "2026-11-16T16:42:00Z" });
  const a = { id: "x", tipo: "nomina", firma: null } as ReciboData;
  const b = { id: "x", tipo: "propina", firma: null } as ReciboData;
  const c = { id: "x", tipo: "nomina", firma: f("Servidor") } as ReciboData;
  it("la firma del servidor manda; la local rellena si no hay; los demás quedan igual", () => {
    const out = conFirmasLocales([a, b], { "x:nomina": f("Local") });
    expect(out[0].firma?.nombre).toBe("Local");
    expect(out[1]).toBe(b);
    expect(conFirmasLocales([c], { "x:nomina": f("Local") })[0]).toBe(c);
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

describe("semanaDe", () => {
  const semana = ["2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"];
  const base: ReciboData = { id: "x", tipo: "nomina", nombre: "Alma", area: "cocina", week: "2026-11-09", monto: 1964.29, pagoFijo: false, firma: null, asistencia: lista, turnos: semana };

  it("nómina: los siete días con su estado, con la falta marcada", () => {
    expect(semanaDe(base)?.map((x) => x.estado)).toEqual(["descanso", "falta", "completo", "completo", "completo", "completo", "medio"]);
  });
  it("propina, pago fijo o sin días conocidos: null", () => {
    expect(semanaDe({ ...base, tipo: "propina" })).toBeNull();
    expect(semanaDe({ ...base, pagoFijo: true })).toBeNull();
    expect(semanaDe({ ...base, asistencia: null, turnos: null })).toBeNull();
  });
});

describe("firma dibujada", () => {
  it("la ruta del PNG llega al recibo desde mis_recibos y desde el pago", () => {
    const firmado = { ...fila, dias: 7, asistencia: [], signed_at: "2026-11-16T16:42:00Z", signed_name: "Ana P" };
    expect(nom({ ...firmado, signed_firma: "r/u/f.png" }, abierto).firma).toEqual({ nombre: "Ana P", fecha: "2026-11-16T16:42:00Z", ruta: "r/u/f.png" });
    expect(nom(firmado, abierto).firma?.ruta).toBeNull(); // recibo viejo: nombre en cursiva
    const { rows } = payRows({ expected: () => true, people: [person], points, days, pool: 7000, paid: [{ ...paid, signed_at: "2026-11-16T16:42:00Z", signed_name: "Ana P", signed_firma: "r/u/f.png" }] });
    expect(fromPayRow(rows[0], ctx, "nomina").firma?.ruta).toBe("r/u/f.png");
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
  const r = { tipo: "nomina", monto: 3083.63 } as const;
  const when = "semana del 9 al 15 nov 2026";
  it("con datos fiscales, el Recibí los usa", () => {
    const f = { razon_social: "Olaf Osteria SA de CV", rfc: "OOS201015AB1" };
    expect(recibiTexto(r, "Olaf Osteria", when, f)).toBe("Recibí de Olaf Osteria SA de CV (RFC OOS201015AB1) la cantidad de $3,083.63 por sueldo de la semana del 9 al 15 nov 2026.");
  });
  it("sin datos fiscales queda con el restaurante", () => {
    expect(recibiTexto(r, "Olaf Osteria", when)).toBe("Recibí de Olaf Osteria la cantidad de $3,083.63 por sueldo de la semana del 9 al 15 nov 2026.");
    expect(recibiTexto(r, "Olaf Osteria", when, {})).toBe(recibiTexto(r, "Olaf Osteria", when));
  });
  it("la propina dice propinas y usa su monto", () => {
    expect(recibiTexto({ tipo: "propina", monto: 100.5 }, "Olaf Osteria", when)).toBe("Recibí de Olaf Osteria la cantidad de $100.50 por propinas de la semana del 9 al 15 nov 2026.");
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
  const pagado = { ...fila, dias: "3.5", asistencia: tres };
  it("con la semana en curso no muestra 'Tu semana' (viernes y sábado no son faltas todavía)", () => {
    expect(nom(pagado, abierto, 1 / 6, "2026-11-13").asistencia).toBeNull();
  });
  it("con la semana cerrada sí, y las faltas son reales", () => {
    const r = nom(pagado, abierto, 1 / 6, "2026-11-15");
    expect(r.asistencia).toHaveLength(3);
    expect(semanaDe(r)?.find((x) => x.day === "2026-11-13")?.estado).toBe("falta");
  });
});
