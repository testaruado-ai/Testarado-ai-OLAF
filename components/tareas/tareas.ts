import { dateEs } from "@/lib/format";
import type { AreaTarea, DiaTareas, Extra, Movimiento, Persona } from "./types";

export type Avance = { hechas: number; total: number };

/** Tareas del dia mas las extras visibles: cuantas van hechas. */
export function avance(d: DiaTareas): Avance {
  const t = d.momentos.flatMap((m) => m.tareas);
  return { hechas: t.filter((x) => x.hecha).length + d.extras.filter((x) => x.hecha).length, total: t.length + d.extras.length };
}

/** Avance de cada area cargada; las que no cargaron (null) no salen. */
export const avancesDe = (dias: (DiaTareas | null)[]): Partial<Record<AreaTarea, Avance>> =>
  Object.fromEntries(dias.flatMap((x) => (x ? [[x.area, avance(x)] as const] : [])));

/** Pestaña del dueño: "Sala 8 de 18", o solo "Sala" si no se cargo. */
export const etiquetaArea = (label: string, a?: Avance) => (a ? `${label} ${a.hechas} de ${a.total}` : label);

/** "Hoy" o la fecha del dia que se ve. */
export const etiquetaDia = (d: Pick<DiaTareas, "day" | "hoy">) => (d.day === d.hoy ? "Hoy" : dateEs(d.day));

/** Nombres de quienes tienen turno; los que cierran, con "(cierra)". soloCierre: solo ellos. */
export const trabajanHoy = (d: DiaTareas, soloCierre = false): string =>
  d.gente
    .filter((p) => p.turno && (!soloCierre || p.turno.cierra))
    .map((p) => (p.turno?.cierra ? `${p.nombre} (cierra)` : p.nombre))
    .join(", ");

/** Copia de la lista con el elemento i movido una posicion; en los extremos no cambia nada. */
export function moverEn<T>(lista: T[], i: number, delta: -1 | 1): T[] {
  const j = i + delta;
  if (j < 0 || j >= lista.length) return [...lista];
  const r = [...lista];
  [r[i], r[j]] = [r[j], r[i]];
  return r;
}

/** Linea de apoyo del selector de la tarea extra. */
export function estadoPersona(p: Persona): string {
  if (!p.con_cuenta) return "Sin cuenta";
  if (!p.turno) return "Descansa ese día";
  const h = (t: string) => t.replace(/^0/, "");
  if (p.turno.cierra) return `Trabaja ${h(p.turno.entra)}, cierra`;
  return p.turno.sale ? `Trabaja ${h(p.turno.entra)} a ${h(p.turno.sale)}` : `Trabaja ${h(p.turno.entra)}`;
}

/** Texto de 1 a 200 caracteres despues de recortar (igual que el check de la base). */
export const textoValido = (t: string): boolean => t.trim().length >= 1 && t.trim().length <= 200;

export const SIN_RED = "Sin conexión. Intenta de nuevo.";

export const sumaDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Hora 24 h en la zona del restaurante. */
export const hhmm = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date(iso));

/** Nota de una extra en "Extras del área"; el aviso (visto o no) solo llega al dueño y al jefe. */
export function notaExtra(e: Pick<Extra, "para_nombre" | "al_area" | "aviso">, tz: string): string {
  if (e.al_area) return `Era de ${e.para_nombre}`;
  if (!e.aviso) return `Para ${e.para_nombre}`;
  return `Para ${e.para_nombre} · ${e.aviso.visto ? `Visto ${hhmm(e.aviso.visto, tz)}` : "Sin ver todavía"}`;
}

/** El personal solo ve hoy o mañana; cualquier otro día cae a hoy. */
export const diaPermitido = (dia: string, hoy: string) => (dia === hoy || dia === sumaDias(hoy, 1) ? dia : hoy);

/** Renglon del historial del dia. */
export function renglonHistorial(m: Movimiento, tz: string): string {
  const t = `${hhmm(m.at, tz)} · ${m.quien}`;
  if (m.accion === "paso") return `${t} pasó «${m.texto}» de ${m.de ?? "alguien"} a ${m.a ?? "alguien"}`;
  if (m.accion === "marco") return `${t} marcó «${m.texto}»${m.con_foto ? " con foto" : ""}`;
  return `${t} desmarcó «${m.texto}»${m.con_foto ? " (se borró la foto)" : ""}`;
}
