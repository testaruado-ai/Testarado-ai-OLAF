import { diaLaboral } from "./reglas/asistencia";
import { todayIso } from "./reglas/semana";

export type Evento = { id: string; at: string; actor: string | null; area: string | null; tipo: string; objeto: string | null; detalle: string | null };
export type Grupo = {
  ids: string[]; actor: string | null; tipo: string; area: string | null; n: number;
  desde: string; hasta: string; objeto: string | null; detalle: string | null; delicado: boolean;
  /** Objetos distintos del grupo (un evento sin objeto cuenta por su id). */
  objetos: Set<string>;
};

export const DELICADOS: ReadonlySet<string> = new Set([
  "producto_quitado", "producto_editado", "vino_quitado", "vino_botellas", "vino_editado",
  "descuento", "gasto_borrado", "corte_subido", "corte_aprobado", "corte_rechazado",
]);

const GAP_MS = 30 * 60_000;

/** Entra de nuevo a viejo y sale igual: mismo actor y tipo seguidos, ≤30 min entre uno y otro; los delicados nunca. */
export function agrupar(eventos: Evento[]): Grupo[] {
  const out: Grupo[] = [];
  for (const e of eventos) {
    const g = out.at(-1);
    if (g && !g.delicado && g.actor === e.actor && g.tipo === e.tipo && Date.parse(g.desde) - Date.parse(e.at) <= GAP_MS) {
      g.ids.push(e.id);
      g.n++;
      g.objetos.add(e.objeto ?? e.id);
      g.desde = e.at;
      if (g.area !== e.area) g.area = null;
      continue;
    }
    out.push({
      ids: [e.id], actor: e.actor, tipo: e.tipo, area: e.area, n: 1, desde: e.at, hasta: e.at,
      objeto: e.objeto, detalle: e.detalle, delicado: DELICADOS.has(e.tipo),
      objetos: new Set([e.objeto ?? e.id]),
    });
  }
  return out;
}

type Datos = { o: string; d: string | null; par: string; fecha: string };
// Una sola: (datos) => frase. Varias: "verbo + sustantivo" y si lleva " de <Area>".
const UNA: Record<string, (x: Datos) => string> = {
  conteo: ({ o, par }) => `contó ${o}${par}`,
  producto_nuevo: ({ o }) => `agregó ${o}`,
  producto_quitado: ({ o }) => `quitó ${o}`,
  producto_regresado: ({ o }) => `regresó ${o}`,
  producto_editado: ({ o, par }) => `editó ${o}${par}`,
  vino_nuevo: ({ o }) => `agregó el vino ${o}`,
  vino_quitado: ({ o }) => `quitó el vino ${o}`,
  vino_botellas: ({ o, d }) => `cambió botellas de ${o}${d ? `: ${d}` : ""}`,
  vino_carta: ({ o, d }) => (d === "fuera de carta" ? `sacó ${o} de la carta` : `puso ${o} en carta`),
  vino_editado: ({ o, par }) => `editó el vino ${o}${par}`,
  vino_recibido: ({ o, d }) => (d ? `recibió ${d} de ${o}` : `recibió ${o}`),
  vino_no_recibido: ({ o }) => `marcó sin recibir ${o}`,
  pedido_vino: ({ o }) => `pidió el vino ${o}`,
  faltante: ({ o }) => `reportó faltante: ${o}`,
  faltante_aprobado: ({ o }) => `aprobó faltante: ${o}`,
  faltante_pedido: ({ o }) => `pidió faltante: ${o}`,
  faltante_llego: ({ o }) => `recibió faltante: ${o}`,
  tarea: ({ o }) => `hizo la tarea ${o}`,
  tarea_extra: ({ o, d }) => `asignó la tarea extra ${o}${d ? ` a ${d}` : ""}`,
  tarea_extra_hecha: ({ o }) => `hizo la tarea extra ${o}`,
  corte_subido: ({ fecha, par }) => `subió el corte${fecha}${par}`,
  corte_aprobado: ({ fecha }) => `aprobó el corte${fecha}`,
  corte_rechazado: ({ fecha, d }) => `rechazó el corte${fecha}${d ? `: ${d}` : ""}`,
  gasto: ({ o, par }) => `registró gasto: ${o}${par}`,
  gasto_borrado: ({ o, par }) => `borró el gasto: ${o}${par}`,
  descuento: ({ o, par }) => `aplicó descuento: ${o}${par}`,
  marca: ({ d }) => `marcó ${d ?? "asistencia"}`,
  pedido_agregado: ({ o, par }) => `agregó ${o} al pedido${par}`,
  pedido_pedido: ({ o }) => `pidió ${o}`,
  pedido_recibido: ({ o }) => `recibió ${o} del pedido`,
};
const VARIAS: Record<string, [string, boolean]> = {
  conteo: ["contó {n} productos", true],
  producto_nuevo: ["agregó {n} productos", true],
  producto_regresado: ["regresó {n} productos", true],
  vino_nuevo: ["agregó {n} vinos", false],
  vino_carta: ["cambió {n} vinos en la carta", false],
  vino_recibido: ["recibió {n} vinos", false],
  vino_no_recibido: ["marcó {n} vinos sin recibir", false],
  pedido_vino: ["pidió {n} vinos", false],
  faltante: ["reportó {n} faltantes", true],
  faltante_aprobado: ["aprobó {n} faltantes", true],
  faltante_pedido: ["pidió {n} faltantes", true],
  faltante_llego: ["recibió {n} faltantes", true],
  tarea: ["hizo {n} tareas", true],
  tarea_extra: ["asignó {n} tareas extra", true],
  tarea_extra_hecha: ["hizo {n} tareas extra", true],
  gasto: ["registró {n} gastos", false],
  marca: ["hizo {n} marcas", true],
  pedido_agregado: ["agregó {n} productos al pedido", false],
  pedido_pedido: ["pidió {n} productos", true],
  pedido_recibido: ["recibió {n} productos del pedido", true],
};

export const areaNombre = (a: string) => a.charAt(0).toUpperCase() + a.slice(1);

// Cuentan eventos, no objetos distintos: un gasto repetido sigue siendo otro gasto.
const POR_EVENTO = new Set(["gasto", "marca"]);

/** "del 22 nov" a partir de "YYYY-MM-DD"; vacío si no es una fecha. */
const delDia = (o: string | null) =>
  o && !Number.isNaN(Date.parse(`${o}T00:00:00Z`))
    ? ` del ${new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${o}T00:00:00Z`)).replace(".", "")}`
    : "";

export function frase(g: Pick<Grupo, "tipo" | "n" | "objeto" | "detalle" | "area"> & { objetos?: Set<string> }): string {
  const n = POR_EVENTO.has(g.tipo) ? g.n : (g.objetos?.size ?? g.n);
  if (g.n > 1 && n > 1) {
    const v = VARIAS[g.tipo];
    if (!v) return `hizo ${g.n} cambios`;
    return v[0].replace("{n}", String(n)) + (v[1] && g.area ? ` de ${areaNombre(g.area)}` : "");
  }
  const f = UNA[g.tipo];
  if (!f) return "hizo un cambio";
  return f({ o: g.objeto ?? "", d: g.detalle, par: g.detalle ? ` (${g.detalle})` : "", fecha: g.tipo.startsWith("corte_") ? delDia(g.objeto) : "" });
}

/** Día laboral (corte a las 06:00 local) `YYYY-MM-DD` de un instante. */
export const diaLocal = (at: string, tz: string): string => diaLaboral(Date.parse(at), tz);

/** Limites UTC [inicio, fin) del dia laboral `dia` (06:00 local a 06:00 local del siguiente), buscando el offset de la zona. */
export function limitesDia(dia: string, tz: string): [string, string] {
  const inicio = (iso: string) => {
    const guess = Date.parse(`${iso}T00:00:00Z`);
    for (const h of [-14, -13, -12, -11, -10, -9, -8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]) {
      const t = guess - h * 3_600_000;
      const d = new Date(t);
      if (todayIso(d, tz) === iso && todayIso(new Date(t - 1), tz) !== iso) return t + 6 * 3_600_000;
    }
    return guess;
  };
  const sig = new Date(Date.parse(`${dia}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return [new Date(inicio(dia)).toISOString(), new Date(inicio(sig)).toISOString()];
}

/** Hora local `HH:MM` de un instante. */
export const hora = (at: string, tz: string): string =>
  new Intl.DateTimeFormat("es-MX", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at));
