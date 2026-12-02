import { TIPOS_LEGIBLES } from "@/lib/archivos";

export const MAX_PDF = 4 * 1024 * 1024;

const AREAS = ["barra", "cocina", "limpieza"] as const;
export type AreaPedido = (typeof AREAS)[number];
export const esArea = (a: string): a is AreaPedido => (AREAS as readonly string[]).includes(a);

/** Como canEdit de Pedido: el dueño, o el jefe de esa área. */
export const puedeLeer = (role: string, areas: string[], area: AreaPedido) =>
  role === "dueno" || (role === "jefe" && areas.includes(area));

export const archivoValido = (f: { type: string; size: number } | null) =>
  !!f && TIPOS_LEGIBLES.includes(f.type) && f.size > 0 && f.size <= MAX_PDF;
