import { areaNombre } from "./actividad";
import { money } from "./format";
import type { Resumen } from "./resumen-reglas";

/** Montos enteros sin ".00" ($12,000); con centavos se conservan ($48,300.50). */
export const peso = (n: number) => money(n).replace(/\.00$/, "");

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** "20% arriba de X" / "9% abajo de X" / "sin cambio de X"; null si no hay con qué comparar. */
function contra(actual: number, antes: number | null, de: string): string | null {
  if (!antes) return null;
  const p = Math.round(((actual - antes) / antes) * 100);
  return p === 0 ? `sin cambio ${de}` : `${Math.abs(p)}% ${p > 0 ? "arriba" : "abajo"} ${de}`;
}

export function lineasVenta(hoy: { total: number; pasada: number | null } | null, semana: { venta: number | null; ventaPrev: number | null }, abierto = true): string[] {
  const una = (etiqueta: string, actual: number, antes: number | null, de: string) => {
    const c = contra(actual, antes, de);
    return `${etiqueta}: ${peso(actual)}${c ? `, ${c}` : ""}.`;
  };
  return [
    !abierto ? "Hoy está cerrado." : hoy ? una("Hoy", hoy.total, hoy.pasada, "del mismo día de la semana pasada") : "Hoy todavía no hay venta capturada.",
    !semana.venta ? "Semana: todavía sin venta capturada." : una("Semana", semana.venta, semana.ventaPrev, "de la pasada"),
  ];
}

export function lineasEquipo(llegadas: Resumen["llegadas"]): string[] {
  if (!llegadas.length) return [];
  const llegaron = llegadas.filter((l) => l.entrada).length;
  const tardes = llegadas.filter((l) => l.tarde).map((l) => `${l.nombre} llegó tarde (${l.entrada}).`);
  const faltan = llegadas.filter((l) => l.sinEntrada).map((l) => `${l.nombre} no ha marcado entrada.`);
  if (llegaron === llegadas.length && !tardes.length) return [llegadas.length === 1 ? "Llegó a tiempo (1)." : `Llegaron todos a tiempo (${llegadas.length}).`];
  return [`${llegaron === 1 ? "Llegó" : "Llegaron"} ${llegaron} de ${llegadas.length}.`, ...tardes, ...faltan];
}

export const lineasTurnos = (turnos: { nombre: string; entra: string; sale: string | null }[]): string[] =>
  turnos.map((t) => `${t.nombre}: ${t.entra} a ${t.sale ?? "cierre"}.`);

export function lineasCaja(corte: Resumen["corte"], gastos: Resumen["gastos"]): string[] {
  const out = [corte ? `Corte ${corte.estado}: ${peso(corte.total)}${corte.por ? ` (subió ${corte.por})` : ""}.` : "Todavía no suben el corte."];
  if (gastos.n) out.push(`${plural(gastos.n, "gasto", "gastos")} por ${peso(gastos.total)}.`);
  return out;
}

export const lineasTareas = (tareas: Resumen["tareas"]): string[] =>
  tareas.filter((t) => t.total > 0).map((t) =>
    t.hechas >= t.total
      ? `${areaNombre(t.area)}: ${t.total === 1 ? "su tarea está hecha" : `todas hechas (${t.total})`}.`
      : `${areaNombre(t.area)}: ${t.hechas} de ${t.total} ${t.total === 1 ? "hecha" : "hechas"}.${t.faltan.length ? ` ${t.faltan.length === 1 ? "Falta" : "Faltan"}: ${t.faltan.join(", ")}.` : ""}`,
  );
