export const MAX_ARCHIVO = 4 * 1024 * 1024;
const TIPOS = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

export const puedeSubir = (role: string) => role === "dueno" || role === "jefe";

export const archivoFactura = (f: { type: string; size: number } | null) =>
  !!f && TIPOS.includes(f.type) && f.size > 0 && f.size <= MAX_ARCHIVO;
