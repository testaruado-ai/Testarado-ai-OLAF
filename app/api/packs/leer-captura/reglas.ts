import { TIPOS_LEGIBLES } from "@/lib/archivos";

export const MAX_ARCHIVO = 4 * 1024 * 1024;

export const puedeSubir = (role: string) => role === "dueno" || role === "jefe";

export const archivoCaptura = (f: { type: string; size: number } | null) =>
  !!f && TIPOS_LEGIBLES.includes(f.type) && f.size > 0 && f.size <= MAX_ARCHIVO;
