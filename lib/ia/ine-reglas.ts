// Sin imports: reglas puras de la revisión de la foto de la INE (la ruta /api/ine/revisar y su prueba).

export type LadoIne = "frente" | "vuelta";
export type RevisionFoto = { ok: boolean; aviso: string | null };

/** Si la IA falla o responde algo raro: no estorba. */
export const SIN_AVISO: RevisionFoto = Object.freeze({ ok: true, aviso: null });

// No le decimos qué lado esperamos: así no lo adivina a nuestro favor.
export const PROMPT_INE = [
  "Revisa esta foto de una credencial INE (México) antes de guardarla.",
  "La credencial puede estar girada, de lado, chueca o no centrada: búscala en toda la imagen.",
  "es_ine: true si es una credencial INE o IFE.",
  "lado: frente (el de la foto de la persona) o vuelta; no_se si no se distingue.",
  "se_ve_completa: true si se ve la credencial entera (las cuatro esquinas), sin partes cortadas, tapadas o borrosas.",
  "se_ve_firma: true si se ve la firma completa y clara. En el frente la firma va abajo, bajo la foto de la persona.",
  "nota: máximo 5 palabras en español.",
  "No escribas ningún dato de la INE (nombre, CURP, clave, domicilio, fechas).",
].join("\n");

/** JSON Schema de la salida estructurada de Claude: JSON compacto y válido. */
export const ESQUEMA_INE = {
  type: "object",
  properties: {
    es_ine: { type: "boolean" },
    lado: { type: "string", enum: ["frente", "vuelta", "no_se"] },
    se_ve_completa: { type: "boolean" },
    se_ve_firma: { type: "boolean" },
    nota: { type: "string" },
  },
  required: ["es_ine", "lado", "se_ve_completa", "se_ve_firma", "nota"],
  additionalProperties: false,
};

/** Tope de la respuesta: el JSON de arriba con una nota corta. */
export const MAX_TOKENS_INE = 80;

const DE_NUEVO = "toma la foto de nuevo, con la INE completa y derecha.";
const NOMBRE = { frente: "el frente", vuelta: "la vuelta" } as const;

/** Arma el aviso para Andrés con la respuesta de la IA. La nota del modelo no se muestra: podría traer datos de la INE. */
export function avisoIne(x: unknown, esperado: LadoIne): RevisionFoto {
  if (typeof x !== "object" || x === null) return SIN_AVISO;
  const { es_ine, lado, se_ve_completa, se_ve_firma } = x as Record<string, unknown>;
  if (typeof es_ine !== "boolean" || typeof se_ve_completa !== "boolean" || typeof se_ve_firma !== "boolean") return SIN_AVISO;
  if (lado !== "frente" && lado !== "vuelta" && lado !== "no_se") return SIN_AVISO;

  let aviso: string | null = null;
  if (!es_ine) aviso = `No parece una INE: ${DE_NUEVO}`;
  else if (lado === "no_se") aviso = `No se distingue de qué lado es: ${DE_NUEVO}`;
  else if (lado !== esperado) aviso = `Parece ${NOMBRE[lado]} de la INE y aquí va ${NOMBRE[esperado]}: cámbiala por la foto de ${NOMBRE[esperado]}.`;
  else if (!se_ve_completa) aviso = `No se ve la INE completa: ${DE_NUEVO}`;
  else if (esperado === "frente" && !se_ve_firma) aviso = `No se ve la firma: ${DE_NUEVO}`;
  return aviso ? { ok: false, aviso } : SIN_AVISO;
}
