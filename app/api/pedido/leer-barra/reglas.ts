export const MAX_PDF = 4 * 1024 * 1024;

export const puedeLeerBarra = (role: string, areas: string[]) =>
  role === "dueno" || (role === "jefe" && areas.includes("barra"));

export const archivoValido = (f: { type: string; size: number } | null) =>
  !!f && f.type === "application/pdf" && f.size > 0 && f.size <= MAX_PDF;
