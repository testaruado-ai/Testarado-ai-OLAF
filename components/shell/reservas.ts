import type { Reserva } from "@/lib/ia/tipos";

export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
export const reservacionesTxt = (n: number) => plural(n, "reservación", "reservaciones");
export const personasTxt = (n: number) => plural(n, "persona", "personas");

// Andrés (30 nov): el desayuno se sirve de 8 a 13; comida y cena de 13 a 22:45.
export const CORTES = { comida: "13:00", cena: "18:00" };
export type Servicio = "desayuno" | "comida" | "cena";
export const SERVICIOS: Servicio[] = ["desayuno", "comida", "cena"];
export type ResumenReservas = Record<Servicio, { personas: number; reservaciones: number; lista: Reserva[] }>;

/** "7:30 pm", "19.30", "7 PM" -> "HH:MM"; lo que no sea hora -> null. */
export function normalizarHora(s: string | null): string | null {
  const m = s?.trim().match(/^(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?\s?m\.?$|^(\d{1,2})[:.](\d{2})(?::\d{2})?(?:\s*h(?:rs?)?\.?)?$/i);
  if (!m) return null;
  let h = Number(m[1] ?? m[4]);
  const min = Number(m[2] ?? m[5] ?? 0);
  if (min > 59) return null;
  if (m[3]) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (m[3].toLowerCase() === "p" ? 12 : 0);
  } else if (h > 23) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** Un día de OpenTable ocupa varias capturas que se enciman: la reservación repetida (mismo nombre, misma hora o sin hora) cuenta una vez. */
export function juntarReservas(listas: Reserva[][]): Reserva[] {
  const clave = (n: string) => n.trim().replace(/\s+/g, " ").toLowerCase();
  const out: Reserva[] = [];
  for (const r of listas.flat()) {
    const h = normalizarHora(r.hora);
    const i = out.findIndex((x) => clave(x.nombre) === clave(r.nombre) && (!h || !normalizarHora(x.hora) || normalizarHora(x.hora) === h));
    if (i < 0) out.push(r);
    else out[i] = { ...out[i], hora: out[i].hora ?? r.hora, personas: out[i].personas ?? r.personas };
  }
  return out;
}

export const servicioDeHora =(hhmm: string): Servicio => (hhmm >= CORTES.cena ? "cena" : hhmm >= CORTES.comida ? "comida" : "desayuno");

export function resumen(reservas: Reserva[]): ResumenReservas {
  const r = Object.fromEntries(SERVICIOS.map((s) => [s, { personas: 0, reservaciones: 0, lista: [] as Reserva[] }])) as ResumenReservas;
  for (const x of reservas) {
    const hora = normalizarHora(x.hora);
    if (!hora || !x.personas || x.personas < 1) continue;
    const g = r[servicioDeHora(hora)];
    g.personas += x.personas;
    g.reservaciones++;
    g.lista.push({ ...x, hora });
  }
  for (const s of SERVICIOS) r[s].lista.sort((a, b) => a.hora!.localeCompare(b.hora!));
  return r;
}

export type ReservaGuardada = { hora: string; nombre: string; personas: number };
/** La lista de `packs.lista` (0059). Viene de la base como JSON: se lee sin confiar en su forma y sale ordenada por hora. */
export function listaDe(json: unknown): ReservaGuardada[] {
  if (!Array.isArray(json)) return [];
  return json
    .flatMap((x): ReservaGuardada[] => {
      const hora = normalizarHora(typeof x?.hora === "string" ? x.hora : null);
      return hora && typeof x.nombre === "string" && Number.isInteger(x.personas) && x.personas > 0 ? [{ hora, nombre: x.nombre, personas: x.personas }] : [];
    })
    .sort((a, b) => a.hora.localeCompare(b.hora));
}
