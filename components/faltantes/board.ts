import type { Area, Shortage, Status } from "./types";

export type AreaFilter = Area | "todas";

export const STALE_MS = 2 * 60 * 60 * 1000;

/** Por aprobar desde hace mas de 2 horas. */
export const isStale = (s: Shortage, now: number) => s.status === "capturado" && now - Date.parse(s.created_at) > STALE_MS;

export function boardView(rows: Shortage[], filter: AreaFilter, weekAgo: number) {
  const shown = rows.filter((s) => s.status !== "resuelto" || Date.parse(s.updated_at) >= weekAgo);
  const areaCounts: Record<AreaFilter, number> = { todas: shown.length, cocina: 0, limpieza: 0, barra: 0 };
  const lists: Record<Status, Shortage[]> = { capturado: [], aprobado: [], pedido: [], resuelto: [] };
  for (const s of shown) {
    areaCounts[s.area]++;
    if (filter === "todas" || filter === s.area) lists[s.status].push(s);
  }
  for (const l of Object.values(lists)) l.sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { lists, areaCounts };
}

const rtf = new Intl.RelativeTimeFormat("es-MX", { numeric: "auto" });
export const ago = (iso: string, now: number) => {
  const min = Math.min(0, Math.round((Date.parse(iso) - now) / 60000)); // futuro (reloj atrasado, fila recien creada) = ahora
  if (Math.abs(min) < 1) return "justo ahora";
  if (Math.abs(min) < 60) return rtf.format(min, "minute");
  // trunc: "hace 2 horas" solo desde 120 min, igual que isStale
  if (Math.abs(min) < 1440) return rtf.format(Math.trunc(min / 60), "hour");
  return rtf.format(Math.trunc(min / 1440), "day");
};
