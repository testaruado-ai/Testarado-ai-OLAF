import { describe, expect, test } from "vitest";
import type { Settings } from "@/lib/tenant";
import { asistenciaCfg, avisosDelDia, avisoTexto, coordsDeEnlace, diaLaboral, horasSalidaTemprana, mapaDelRango, validarAsistencia, type Marca } from "../asistencia";

describe("coordsDeEnlace (pegar enlace de Google Maps)", () => {
  test("enlace de un lugar: el pin exacto (!3d lat !4d lng)", () =>
    expect(coordsDeEnlace("https://www.google.com/maps/place/Olaf+Osteria/@19.4255,-99.1637,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d19.4255425!4d-99.1611208"))
      .toEqual({ lat: 19.4255425, lng: -99.1611208, exacto: true }));
  test("solo @lat,lng: es el centro del mapa, no el pin", () =>
    expect(coordsDeEnlace("https://www.google.com/maps/@19.4255,-99.1611,18z")).toEqual({ lat: 19.4255, lng: -99.1611, exacto: false }));
  test("q=lat,lng y coordenadas sueltas: exactas", () => {
    expect(coordsDeEnlace("https://maps.google.com/?q=19.4255,-99.1611")).toEqual({ lat: 19.4255, lng: -99.1611, exacto: true });
    expect(coordsDeEnlace("19.4255425, -99.1611208")).toEqual({ lat: 19.4255425, lng: -99.1611208, exacto: true });
  });
  test("mapa incrustado (!2d lng !3d lat): centro del mapa", () =>
    expect(coordsDeEnlace('<iframe src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3762.69!2d-99.16369042405796!3d19.42558804090314!2m3">'))
      .toEqual({ lat: 19.42558804090314, lng: -99.16369042405796, exacto: false }));
  test("enlace corto o texto sin coordenadas: null", () => {
    expect(coordsDeEnlace("https://maps.app.goo.gl/abc123")).toBeNull();
    expect(coordsDeEnlace("Liverpool 92")).toBeNull();
    expect(coordsDeEnlace("@123.5,-99.1")).toBeNull(); // latitud imposible
  });
});

describe("mapaDelRango (círculo del rango sobre el mapa)", () => {
  test("el círculo queda de un tamaño visible (entre 30 y 90 px de radio)", () => {
    for (const radio of [20, 50, 100, 300, 1000]) {
      const { radioPx } = mapaDelRango(19.4255, radio);
      expect(radioPx).toBeGreaterThanOrEqual(30);
      expect(radioPx).toBeLessThanOrEqual(90);
    }
  });
  test("20 m necesita más acercamiento que 300 m", () => expect(mapaDelRango(19.4255, 20).zoom).toBeGreaterThan(mapaDelRango(19.4255, 300).zoom));
});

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
    expect(cfg).toEqual({ lat: null, lng: null, radio_m: 100, completo_h: 6, medio_h: 3, tolerancia_min: 10, cierre: "23:00" }));
  test("lo configurado pisa el valor por omisión", () =>
    expect(asistenciaCfg({ asistencia: { radio_m: 50, lat: 19.4 } } as Settings)).toMatchObject({ radio_m: 50, lat: 19.4, lng: null }));
  test("un undefined explícito no pisa el valor por omisión", () =>
    expect(asistenciaCfg({ asistencia: { radio_m: undefined, lat: 19.4 } } as unknown as Settings)).toMatchObject({ radio_m: 100, lat: 19.4 }));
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
  const ok = { radio_m: 100, completo_h: 6, medio_h: 3, tolerancia_min: 10, cierre: "23:00" };
  test("valores por omision son validos", () => expect(validarAsistencia(ok)).toBeNull());
  test("radio fuera de rango", () => expect(validarAsistencia({ ...ok, radio_m: 19 })).toMatch(/20 y 1000/));
  test("radio de 20 m es valido (GPS aparte suma hasta otro rango)", () => expect(validarAsistencia({ ...ok, radio_m: 20 })).toBeNull());
  test("turno completo fuera de rango", () => expect(validarAsistencia({ ...ok, completo_h: 17 })).not.toBeNull());
  test("medio turno debe ser menor que completo", () => expect(validarAsistencia({ ...ok, medio_h: 6 })).not.toBeNull());
  test("medio turno minimo 0.5", () => expect(validarAsistencia({ ...ok, medio_h: 0.4 })).not.toBeNull());
  test("tolerancia fuera de rango", () => expect(validarAsistencia({ ...ok, tolerancia_min: 121 })).not.toBeNull());
  test("radio no entero", () => expect(validarAsistencia({ ...ok, radio_m: 100.5 })).toMatch(/entero/));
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
