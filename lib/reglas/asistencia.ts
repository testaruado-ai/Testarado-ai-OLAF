import type { Settings } from "@/lib/tenant";
import { num } from "@/lib/format";

export type AsistenciaCfg = {
  lat: number | null;
  lng: number | null;
  radio_m: number;
  completo_h: number;
  medio_h: number;
  tolerancia_min: number;
  /** Hora de cierre del local, "HH:MM" 24 h. */
  cierre: string;
};
export type Marca = {
  day: string;
  kind: "entrada" | "salida";
  at: string;
  result: "dentro" | "lejos" | "sin_gps" | "qr";
  distance_m: number | null;
};
export type Aviso = "sin_gps" | "lejos" | "sin_salida" | "sin_entrada" | "retardo" | "pocas_horas";

const OMISION: AsistenciaCfg = { lat: null, lng: null, radio_m: 100, completo_h: 6, medio_h: 3, tolerancia_min: 10, cierre: "23:00" };

// Un undefined explicito no pisa el valor por omision.
export const asistenciaCfg = (s: Settings): AsistenciaCfg => ({
  ...OMISION,
  ...Object.fromEntries(Object.entries(s.asistencia ?? {}).filter(([, v]) => v !== undefined)),
});

/** Texto de error (para toast) si algun valor esta fuera de rango; null si todo es valido. */
export function validarAsistencia(c: Pick<AsistenciaCfg, "radio_m" | "completo_h" | "medio_h" | "tolerancia_min" | "cierre">): string | null {
  const en = (v: number, a: number, b: number) => Number.isFinite(v) && v >= a && v <= b;
  if (!Number.isInteger(c.radio_m)) return "El rango del negocio debe ser un número entero de metros.";
  if (!Number.isInteger(c.tolerancia_min)) return "La tolerancia de llegada debe ser un número entero de minutos.";
  if (!en(c.radio_m, 20, 1000)) return "El rango del negocio debe estar entre 20 y 1000 m.";
  if (!en(c.completo_h, 1, 16)) return "El turno completo debe estar entre 1 y 16 horas.";
  if (!en(c.medio_h, 0.5, 16) || c.medio_h >= c.completo_h) return "El medio turno debe ser de al menos 0.5 horas y menor que el turno completo.";
  if (!en(c.tolerancia_min, 0, 120)) return "La tolerancia de llegada debe estar entre 0 y 120 min.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(c.cierre)) return "La hora de cierre debe ser HH:MM, por ejemplo 23:00.";
  return null;
}

/** Minutos desde medianoche, hora local. */
function minutosLocales(iso: string, tz: string): number {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(iso));
  const get = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return get("hour") * 60 + get("minute");
}

const minutosDe = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export function avisosDelDia(
  marcas: Marca[],
  turno: { starts_at: string } | null,
  cfg: AsistenciaCfg,
  tz: string,
  hoy: string,
): Aviso[] {
  if (marcas.length === 0) return [];
  const entrada = marcas.find((x) => x.kind === "entrada");
  const salida = marcas.findLast((x) => x.kind === "salida");
  const out: Aviso[] = [];
  if (marcas.some((x) => x.result === "sin_gps")) out.push("sin_gps");
  if (marcas.some((x) => x.result === "lejos")) out.push("lejos");
  if (!entrada) out.push("sin_entrada");
  else if (!salida && marcas[0].day < hoy) out.push("sin_salida");
  if (entrada && turno && minutosLocales(entrada.at, tz) > minutosDe(turno.starts_at) + cfg.tolerancia_min) out.push("retardo");
  if (entrada && salida && (Date.parse(salida.at) - Date.parse(entrada.at)) / 3.6e6 < cfg.medio_h) out.push("pocas_horas");
  return out;
}

/** Día laboral de la base (corte a las 06:00) como YYYY-MM-DD en la zona del restaurante. */
export const diaLaboral = (now: number, tz: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(now - 6 * 3.6e6));

/** Horas desde la entrada si es menos que medio turno (la salida contaría 0); si no, null. */
export function horasSalidaTemprana(entradaAt: string, now: number, medioH: number): number | null {
  const h = (now - Date.parse(entradaAt)) / 3.6e6;
  return h < medioH ? Math.max(0, h) : null;
}

export function avisoTexto(a: Aviso, distancia?: number | null): string {
  switch (a) {
    case "sin_gps": return "Sin GPS";
    case "lejos": return distancia == null ? "Lejos del restaurante" : `Lejos del restaurante (${num(distancia)} m)`;
    case "sin_salida": return "Sin salida";
    case "sin_entrada": return "Sin entrada";
    case "retardo": return "Retardo";
    case "pocas_horas": return "Muy pocas horas";
  }
}

const NUM = String.raw`(-?\d{1,3}(?:\.\d+)?)`;
const COMA = String.raw`(?:,|%2C)\s*`;
// [patrón, es el pin del lugar (no el centro del mapa), viene primero la longitud]
const ENLACES: [RegExp, boolean, boolean][] = [
  [new RegExp(`!3d${NUM}!4d${NUM}`), true, false], // enlace de un lugar: el pin
  [new RegExp(`[?&](?:q|ll|query|center)=${NUM}${COMA}${NUM}`), true, false],
  [new RegExp(`^${NUM}${COMA}${NUM}$`), true, false], // "19.4255, -99.1611"
  [new RegExp(`@${NUM},${NUM}`), false, false], // hacia donde mira el mapa
  [new RegExp(`!2d${NUM}!3d${NUM}`), false, true], // mapa incrustado: su centro
];

/** Coordenadas de un enlace de Google Maps o de "lat, lng". `exacto`: es el pin del lugar; si no, es el centro del mapa. */
export function coordsDeEnlace(texto: string): { lat: number; lng: number; exacto: boolean } | null {
  const t = texto.trim();
  for (const [re, exacto, lngPrimero] of ENLACES) {
    const m = t.match(re);
    if (!m) continue;
    const [a, b] = [Number(m[1]), Number(m[2])];
    const [lat, lng] = lngPrimero ? [b, a] : [a, b];
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng, exacto };
  }
  return null;
}

/** Acercamiento del mapa para que el círculo del rango mida unos 60 px de radio (mosaicos de 256 px, Web Mercator). */
export function mapaDelRango(lat: number, radioM: number) {
  const metrosPorPx0 = 156543.03392 * Math.cos((lat * Math.PI) / 180);
  const zoom = Math.max(3, Math.min(20, Math.round(Math.log2((metrosPorPx0 * 60) / radioM))));
  return { zoom, radioPx: (radioM * 2 ** zoom) / metrosPorPx0 };
}
