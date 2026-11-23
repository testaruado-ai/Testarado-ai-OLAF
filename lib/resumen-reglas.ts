import { areaNombre } from "./actividad";
import { minLaborales } from "./reglas/asistencia";

export type Resumen = {
  dia: string;
  abierto: boolean;
  despuesDelCierre: boolean;
  venta: { total: number; pasada: number | null } | null;
  corte: { estado: "pendiente" | "aprobado" | "rechazado"; por: string | null; hora: string | null; total: number } | null;
  gastos: { n: number; total: number };
  llegadas: { nombre: string; entrada: string | null; sinEntrada: boolean; tarde: boolean; salida: string | null }[];
  tareas: { area: string; hechas: number; total: number; faltan: string[] }[];
  faltantes: { reportados: number; aprobados: number; resueltos: number; porAprobar: number };
  barra: { contados: number };
  vinos: { recibidas: number; nuevos: number; quitados: number; pedidosConFaltantes: number };
  cambios: { hora: string; quien: string; frase: string }[];
  descuentos: { nota: string; monto: number }[];
};

/** Las 7 reglas de "Lo que hay que revisar", en orden. */
export function porRevisar(r: Resumen): string[] {
  const out: string[] = [];
  if (r.abierto && !r.corte && r.despuesDelCierre) out.push("Falta el corte del día.");
  if (r.corte?.estado === "pendiente") out.push("El corte está pendiente de aprobar.");
  if (r.corte?.estado === "rechazado") out.push("El corte fue rechazado.");
  for (const l of r.llegadas) if (l.sinEntrada) out.push(`${l.nombre} no marcó entrada.`);
  for (const l of r.llegadas) if (l.entrada && l.tarde) out.push(`${l.nombre} llegó tarde (${l.entrada}).`);
  if (r.abierto) {
    for (const t of r.tareas) {
      const n = t.total - t.hechas;
      if (n > 0) out.push(`${areaNombre(t.area)}: ${n === 1 ? "falta 1 tarea" : `faltan ${n} tareas`}.`);
    }
  }
  out.push(...porAprobar(r.faltantes.porAprobar));
  const p = r.vinos.pedidosConFaltantes;
  if (p > 0) out.push(p === 1 ? "1 pedido de vino con botellas sin llegar." : `${p} pedidos de vino con botellas sin llegar.`);
  return out;
}

// Frases que comparten el día y la semana.
const arriba = (actual: number, antes: number | null, contra: string): string[] => {
  const p = antes && antes > 0 ? Math.round(((actual - antes) / antes) * 100) : 0;
  return p > 0 ? [`Venta ${p}% arriba ${contra}.`] : [];
};
const resueltos = (n: number) => (n ? [n === 1 ? "1 faltante resuelto." : `${n} faltantes resueltos.`] : []);
const botellas = (n: number) => (n ? [n === 1 ? "Llegó 1 botella de vino." : `Llegaron ${n} botellas de vino.`] : []);
const porAprobar = (n: number) => (n ? [n === 1 ? "1 faltante por aprobar." : `${n} faltantes por aprobar.`] : []);

/** "Va bien" del día, en orden; solo las que aplican. */
export function vaBien(r: Resumen): string[] {
  const out = r.venta ? arriba(r.venta.total, r.venta.pasada, "del mismo día de la semana pasada") : [];
  if (r.corte?.estado === "aprobado") out.push("Corte aprobado.");
  // Todos con entrada y a tiempo: alguien que aún no llega no cuenta como "a tiempo".
  if (r.llegadas.length && r.llegadas.every((l) => l.entrada && !l.tarde)) out.push(r.llegadas.length === 1 ? "Llegó a tiempo." : "Todos llegaron a tiempo.");
  for (const t of r.tareas)
    if (t.total && t.hechas === t.total) out.push(`${areaNombre(t.area)} terminó ${t.total === 1 ? "su tarea" : `sus ${t.total} tareas`}.`);
  out.push(...resueltos(r.faltantes.resueltos), ...botellas(r.vinos.recibidas));
  const b = r.barra.contados;
  if (b) out.push(b === 1 ? "Se contó 1 producto de barra." : `Se contaron ${b} productos de barra.`);
  return out;
}

/** Frases de la semana con los días abiertos; `venta` ya viene sumada (solo días con venta de ambas semanas). */
export function semanaFrases(rs: Resumen[], venta: { actual: number; anterior: number | null }): { revisar: string[]; bien: string[] } {
  const cuenta = (f: (r: Resumen) => number) => rs.reduce((s, r) => s + f(r), 0);
  const sinCorte = cuenta((r) => +(r.abierto && !r.corte && r.despuesDelCierre));
  const rechazados = cuenta((r) => +(r.corte?.estado === "rechazado"));
  const tardes = cuenta((r) => r.llegadas.filter((l) => l.entrada && l.tarde).length);
  const sinEntrada = cuenta((r) => r.llegadas.filter((l) => l.sinEntrada).length);
  const llegaron = cuenta((r) => r.llegadas.filter((l) => l.entrada).length);
  const hechas = cuenta((r) => r.tareas.reduce((s, t) => s + t.hechas, 0));
  const total = cuenta((r) => r.tareas.reduce((s, t) => s + t.total, 0));

  const revisar: string[] = [];
  if (sinCorte) revisar.push(`Faltó el corte ${sinCorte === 1 ? "1 día" : `${sinCorte} días`}.`);
  if (rechazados) revisar.push(rechazados === 1 ? "1 corte rechazado." : `${rechazados} cortes rechazados.`);
  if (tardes) revisar.push(tardes === 1 ? "1 llegada tarde." : `${tardes} llegadas tarde.`);
  if (sinEntrada) revisar.push(sinEntrada === 1 ? "1 vez sin marcar entrada." : `${sinEntrada} veces sin marcar entrada.`);
  // floor: 199 de 200 no debe decir 100%; *100 antes de dividir (29/100*100 da 28.99…).
  if (hechas < total) revisar.push(`Tareas: ${Math.floor((hechas * 100) / total)}% hechas.`);
  revisar.push(...porAprobar(rs.at(-1)?.faltantes.porAprobar ?? 0)); // son los pendientes de ahora, no de cada día

  const bien = arriba(venta.actual, venta.anterior, "de la semana anterior");
  if (total && hechas === total) bien.push("Todas las tareas hechas.");
  bien.push(...resueltos(cuenta((r) => r.faltantes.resueltos)), ...botellas(cuenta((r) => r.vinos.recibidas)));
  if (llegaron && !tardes) bien.push("Nadie llegó tarde.");
  return { revisar, bien };
}

export const mueve = (dia: string, d: number) => new Date(Date.parse(`${dia}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
export const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Ya debió marcar entrada: día pasado, u hoy después de starts_at + tolerancia. */
export function faltaEntrada(dia: string, hoy: string, ahoraLocalHHMM: string, startsAt: string, toleranciaMin: number): boolean {
  if (dia !== hoy) return dia < hoy;
  return minLaborales(ahoraLocalHHMM) >= minLaborales(startsAt) + toleranciaMin;
}

/** Pedido de vino de hace 3 días o más: ya debió llegar. */
export const pedidoAtrasado = (orderedOn: string, dia: string): boolean => orderedOn <= mueve(dia, -3);

/** Día cerrado y sin nada que mostrar. */
export const sinDatos = (r: Resumen): boolean =>
  !r.abierto && !r.venta && !r.corte && !r.gastos.n && !r.llegadas.length && !r.cambios.length && !r.descuentos.length
  && !r.faltantes.reportados && !r.faltantes.aprobados && !r.faltantes.resueltos && !r.barra.contados
  && !r.vinos.recibidas && !r.vinos.nuevos && !r.vinos.quitados;

const obj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** jsonb de `tareas_del_dia` → hechas/total/faltan (hasta 3) del área; null si no hay tareas o el formato no sirve. */
export function tareasDeArea(area: string, json: unknown): Resumen["tareas"][number] | null {
  if (!obj(json) || !Array.isArray(json.momentos)) return null;
  const r = { area, hechas: 0, total: 0, faltan: [] as string[] };
  for (const m of json.momentos) {
    if (!obj(m) || !Array.isArray(m.tareas)) continue;
    for (const t of m.tareas) {
      if (!obj(t)) continue;
      r.total++;
      if (t.hecha != null) r.hechas++;
      else if (r.faltan.length < 3 && typeof t.texto === "string") r.faltan.push(t.texto);
    }
  }
  return r.total ? r : null;
}
