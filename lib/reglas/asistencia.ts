import type { Settings } from "@/lib/tenant";
import { num } from "@/lib/format";

export type AsistenciaCfg = {
  completo_h: number;
  medio_h: number;
  tolerancia_min: number;
  /** Hora de cierre del local, "HH:MM" 24 h. */
  cierre: string;
  /** Cierre por día de la semana (1 = lunes … 7 = domingo); lo que falte usa `cierre`. */
  cierres?: Partial<Record<"1" | "2" | "3" | "4" | "5" | "6" | "7", string>>;
};
export type Marca = {
  day: string;
  kind: "entrada" | "salida";
  at: string;
  result: "dentro" | "lejos" | "sin_gps" | "qr" | "sin_senal";
  distance_m: number | null;
};
export type Aviso = "sin_gps" | "sin_senal" | "lejos" | "sin_salida" | "sin_entrada" | "retardo" | "pocas_horas";

const OMISION: AsistenciaCfg = { completo_h: 6, medio_h: 3, tolerancia_min: 10, cierre: "23:00" };

// Un undefined explicito no pisa el valor por omision.
export const asistenciaCfg = (s: Settings): AsistenciaCfg => ({
  ...OMISION,
  ...Object.fromEntries(Object.entries(s.asistencia ?? {}).filter(([, v]) => v !== undefined)),
});

/** Texto de error (para toast) si algun valor esta fuera de rango; null si todo es valido. */
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

export function validarAsistencia(c: Pick<AsistenciaCfg, "completo_h" | "medio_h" | "tolerancia_min" | "cierre" | "cierres">): string | null {
  const en = (v: number, a: number, b: number) => Number.isFinite(v) && v >= a && v <= b;
  if (!Number.isInteger(c.tolerancia_min)) return "La tolerancia de llegada debe ser un número entero de minutos.";
  if (!en(c.completo_h, 1, 16)) return "El turno completo debe estar entre 1 y 16 horas.";
  if (!en(c.medio_h, 0.5, 16) || c.medio_h >= c.completo_h) return "El medio turno debe ser de al menos 0.5 horas y menor que el turno completo.";
  if (!en(c.tolerancia_min, 0, 120)) return "La tolerancia de llegada debe estar entre 0 y 120 min.";
  if (!HHMM.test(c.cierre)) return "La hora de cierre debe ser HH:MM, por ejemplo 23:00.";
  for (const [k, v] of Object.entries(c.cierres ?? {})) {
    if (!HHMM.test(v)) return `La hora de cierre del ${DIAS[Number(k) - 1]} debe ser HH:MM, por ejemplo 23:00.`;
    // El aviso de la noche no cabría antes del cambio de día a las 06:00.
    if (v >= "05:00" && v < "06:00") return `La hora de cierre del ${DIAS[Number(k) - 1]} no puede ser entre 5:00 y 5:59.`;
  }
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

/** Hora de cierre del día `dia` (YYYY-MM-DD): la de su día de la semana si es válida, si no la general. */
export function cierreDel(cfg: AsistenciaCfg, dia: string): string {
  const c = cfg.cierres?.[String(new Date(`${dia}T00:00:00Z`).getUTCDay() || 7) as keyof NonNullable<AsistenciaCfg["cierres"]>];
  return c && HHMM.test(c) ? c : cfg.cierre;
}

/** Minutos desde 00:00 de la hora "HH:MM"; antes de las 06:00 cuenta como la madrugada del mismo día laboral (+24 h). */
export const minLaborales = (hhmm: string): number => {
  const m = minutosDe(hhmm);
  return m < 360 ? m + 1440 : m;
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
  if (marcas.some((x) => x.result === "sin_senal")) out.push("sin_senal");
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
    case "sin_senal": return "Enviada sin señal";
    case "lejos": return distancia == null ? "Lejos del restaurante" : `Lejos del restaurante (${num(distancia)} m)`;
    case "sin_salida": return "Sin salida";
    case "sin_entrada": return "Sin entrada";
    case "retardo": return "Retardo";
    case "pocas_horas": return "Muy pocas horas";
  }
}
