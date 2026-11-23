import { describe, expect, test } from "vitest";
import type { Settings } from "@/lib/tenant";
import { asistenciaCfg, avisosDelDia, avisoTexto, cierreDel, diaLaboral, minLaborales, horasSalidaTemprana, validarAsistencia, type Marca } from "../asistencia";

const tz = "America/Mexico_City";
const cfg = asistenciaCfg({} as Settings);
const turno = { starts_at: "15:00:00" };
// Ciudad de Mexico es UTC-6 todo el año (sin horario de verano desde 2022): 15:08 local = 21:08Z.
const m = (kind: "entrada" | "salida", utc: string, result: Marca["result"] = "dentro", distance_m: number | null = 10): Marca => ({
  day: "2026-11-10",
  kind,
  at: `2026-11-${utc < "12:00" ? "11" : "10"}T${utc}:00Z`, // UTC de madrugada = noche local del mismo dia de trabajo
  result,
  distance_m,
});

describe("asistenciaCfg", () => {
  test("sin asistencia usa los valores por omisión", () =>
    expect(cfg).toEqual({ completo_h: 6, medio_h: 3, tolerancia_min: 10, cierre: "23:00" }));
  test("lo configurado pisa el valor por omisión", () =>
    expect(asistenciaCfg({ asistencia: { medio_h: 4 } } as Settings)).toMatchObject({ medio_h: 4, completo_h: 6 }));
  test("un undefined explícito no pisa el valor por omisión", () =>
    expect(asistenciaCfg({ asistencia: { medio_h: undefined, completo_h: 8 } } as unknown as Settings)).toMatchObject({ medio_h: 3, completo_h: 8 }));
});

describe("avisosDelDia", () => {
  test("tolerancia exacta: 15:10 sin retardo, 15:11 retardo", () => {
    expect(avisosDelDia([m("entrada", "21:10"), m("salida", "05:00")], turno, cfg, tz, "2026-11-12")).toEqual([]);
    expect(avisosDelDia([m("entrada", "21:11"), m("salida", "05:00")], turno, cfg, tz, "2026-11-12")).toEqual(["retardo"]);
  });
  test("entrada 15:08 con turno 15:00: sin retardo", () =>
    expect(avisosDelDia([m("entrada", "21:08"), m("salida", "05:00")], turno, cfg, tz, "2026-11-12")).toEqual([]));
  test("entrada 15:11: retardo", () =>
    expect(avisosDelDia([m("entrada", "21:11"), m("salida", "05:00")], turno, cfg, tz, "2026-11-12")).toEqual(["retardo"]));
  test("entrada antes del turno (14:50): sin retardo", () =>
    expect(avisosDelDia([m("entrada", "20:50"), m("salida", "05:00")], turno, cfg, tz, "2026-11-12")).toEqual([]));
  test("sin turno no hay retardo", () =>
    expect(avisosDelDia([m("entrada", "23:00"), m("salida", "05:00")], null, cfg, tz, "2026-11-12")).toEqual([]));
  test("entrada sin_gps: aviso sin_gps", () =>
    expect(avisosDelDia([m("entrada", "21:00", "sin_gps", null), m("salida", "05:00")], turno, cfg, tz, "2026-11-12")).toEqual(["sin_gps"]));
  test("entrada lejos: aviso lejos", () =>
    expect(avisosDelDia([m("entrada", "21:00", "lejos", 350), m("salida", "05:00")], turno, cfg, tz, "2026-11-12")).toEqual(["lejos"]));
  test("qr nunca da aviso de ubicación", () =>
    expect(avisosDelDia([m("entrada", "21:00", "qr", null), m("salida", "05:00", "qr", null)], turno, cfg, tz, "2026-11-12")).toEqual([]));
  test("solo entrada en un día pasado: sin_salida", () =>
    expect(avisosDelDia([m("entrada", "21:00")], turno, cfg, tz, "2026-11-12")).toEqual(["sin_salida"]));
  test("solo entrada hoy: sin avisos", () =>
    expect(avisosDelDia([m("entrada", "21:00")], turno, cfg, tz, "2026-11-10")).toEqual([]));
  test("solo salida: sin_entrada", () =>
    expect(avisosDelDia([m("salida", "05:00")], turno, cfg, tz, "2026-11-12")).toEqual(["sin_entrada"]));
  test("entrada 15:00 y salida 17:00: pocas_horas", () =>
    expect(avisosDelDia([m("entrada", "21:00"), m("salida", "23:00")], turno, cfg, tz, "2026-11-12")).toEqual(["pocas_horas"]));
  test("sin marcas: sin avisos", () => expect(avisosDelDia([], turno, cfg, tz, "2026-11-12")).toEqual([]));
});

describe("avisoTexto", () => {
  test("textos fijos", () => {
    expect(avisoTexto("sin_gps")).toBe("Sin GPS");
    expect(avisoTexto("sin_salida")).toBe("Sin salida");
    expect(avisoTexto("sin_entrada")).toBe("Sin entrada");
    expect(avisoTexto("retardo")).toBe("Retardo");
    expect(avisoTexto("pocas_horas")).toBe("Muy pocas horas");
  });
  test("lejos con distancia", () => expect(avisoTexto("lejos", 350)).toBe("Lejos del restaurante (350 m)"));
});

describe("validarAsistencia", () => {
  const ok = { completo_h: 6, medio_h: 3, tolerancia_min: 10, cierre: "23:00" };
  test("valores por omision son validos", () => expect(validarAsistencia(ok)).toBeNull());
  test("solo turnos, tolerancia y cierre", () => expect(validarAsistencia({ completo_h: 6, medio_h: 3, tolerancia_min: 10, cierre: "23:00" })).toBeNull());
  test("turno completo fuera de rango", () => expect(validarAsistencia({ ...ok, completo_h: 17 })).not.toBeNull());
  test("medio turno debe ser menor que completo", () => expect(validarAsistencia({ ...ok, medio_h: 6 })).not.toBeNull());
  test("medio turno minimo 0.5", () => expect(validarAsistencia({ ...ok, medio_h: 0.4 })).not.toBeNull());
  test("tolerancia fuera de rango", () => expect(validarAsistencia({ ...ok, tolerancia_min: 121 })).not.toBeNull());
  test("cierre HH:MM válido", () => expect(validarAsistencia({ ...ok, cierre: "00:00" })).toBeNull());
  test.each(["24:00", "7:5", "ab", "23:60"])("cierre inválido %s", (cierre) =>
    expect(validarAsistencia({ ...ok, cierre })).toBe("La hora de cierre debe ser HH:MM, por ejemplo 23:00."));
  test("tolerancia no entera", () => expect(validarAsistencia({ ...ok, tolerancia_min: 10.5 })).toMatch(/entero/));
});

describe("diaLaboral", () => {
  test("antes de las 06:00 sigue el día anterior", () => {
    expect(diaLaboral(Date.parse("2026-11-17T10:00:00Z"), tz)).toBe("2026-11-16"); // 04:00 local
    expect(diaLaboral(Date.parse("2026-11-17T12:30:00Z"), tz)).toBe("2026-11-17"); // 06:30 local
  });
});

describe("horasSalidaTemprana", () => {
  const entrada = "2026-11-16T21:00:00Z";
  test("menos de medio turno devuelve las horas", () => expect(horasSalidaTemprana(entrada, Date.parse("2026-11-16T22:30:00Z"), 3)).toBe(1.5));
  test("con medio turno o más es null", () => expect(horasSalidaTemprana(entrada, Date.parse("2026-11-17T00:00:00Z"), 3)).toBeNull());
});

describe("sin_senal", () => {
  test("una marca enviada sin señal agrega el aviso", () => {
    const m: Marca = { day: "2026-11-16", kind: "entrada", at: "2026-11-16T21:00:00Z", result: "sin_senal", distance_m: null };
    expect(avisosDelDia([m], null, cfg, tz, "2026-11-16")).toContain("sin_senal");
  });
  test("texto", () => expect(avisoTexto("sin_senal")).toBe("Enviada sin señal"));
});

describe("cierreDel", () => {
  const c = { ...cfg, cierre: "23:00", cierres: { "4": "00:00", "7": "19:00" } } as const;
  test("jueves", () => expect(cierreDel(c, "2026-11-26")).toBe("00:00"));
  test("domingo", () => expect(cierreDel(c, "2026-11-29")).toBe("19:00"));
  test("martes cae al general", () => expect(cierreDel(c, "2026-11-24")).toBe("23:00"));
  test("hora inválida cae al general", () => expect(cierreDel({ ...c, cierres: { "2": "25:00" } }, "2026-11-24")).toBe("23:00"));
});

describe("minLaborales", () => {
  test("pasada la medianoche suma 24 h", () => expect(minLaborales("00:30")).toBe(1470));
  test("noche", () => expect(minLaborales("23:00")).toBe(1380));
  test("corte a las 06:00", () => expect(minLaborales("06:00")).toBe(360));
});

describe("validarAsistencia cierres", () => {
  test("cierre por día inválido", () =>
    expect(validarAsistencia({ ...cfg, cierres: { "4": "24:00" } })).toBe("La hora de cierre del jueves debe ser HH:MM, por ejemplo 23:00."));
  test("cierre entre 5:00 y 5:59 no cabe antes del cambio de día", () =>
    expect(validarAsistencia({ ...cfg, cierres: { "5": "05:30" } })).toBe("La hora de cierre del viernes no puede ser entre 5:00 y 5:59."));
  test("cierres válidos", () => expect(validarAsistencia({ ...cfg, cierres: { "4": "00:00" } })).toBeNull());
});
