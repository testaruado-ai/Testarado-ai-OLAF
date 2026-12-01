// Sin imports: lo usan las rutas (vía firma.ts), la tarjeta y scripts/probar-firma.mjs (Node lo carga tal cual).

export const RESULTADOS = ["se_parece", "no_se_parece", "no_se_ve"] as const;
export type Resultado = (typeof RESULTADOS)[number];
/** nota = el texto corto que lee Andrés en la tarjeta. */
export type Revision = { resultado: Resultado; nota: string };

/** La IA no dio una respuesta válida (o no hay llave). Se compara por identidad: se guarda sin modelo y la tarjeta la reintenta pasadas REINTENTO_HORAS. */
export const FALLA: Revision = Object.freeze({ resultado: "no_se_ve", nota: "No se pudo revisar" });

/** Espera antes de volver a mandar a la IA una revisión que falló: abrir la tarjeta otra vez no vuelve a gastar. */
export const REINTENTO_HORAS = 12;

/**
 * ¿Se manda a la IA? Si nunca se revisó, o si no se comparó (modelo null) y ya tiene INE.
 * Si lo que falló fue la IA (nota de FALLA), solo pasadas REINTENTO_HORAS; "Falta su INE" se reintenta en cuanto la suben.
 */
export function porRevisar(r: { nota: string | null; modelo: string | null; revisado_at: string } | undefined, conIne: boolean, ahora = Date.now()) {
  if (!r) return true;
  if (r.modelo !== null || !conIne) return false;
  return r.nota !== FALLA.nota || ahora - Date.parse(r.revisado_at) >= REINTENTO_HORAS * 3_600_000;
}

// Corto a propósito (Alex, 1 dic): se manda en cada firma. Flexible: si duda, pasa.
export const PROMPT_FIRMA = [
  "Imagen 1: firma hecha con el dedo en un celular (más tosca que con pluma).",
  "Imagen 2: zona de una credencial INE donde va la firma de la persona.",
  "¿Es la misma firma? Sé flexible: si la forma general se parece o tienes duda, es si. Es no solo si claramente es otra firma.",
  "Responde una sola palabra: si, no, o no_se_ve si en la imagen 2 no hay firma.",
].join("\n");

/** Tope de la respuesta: una palabra. */
export const MAX_TOKENS_FIRMA = 5;

/** Lee la palabra del modelo (si / no / no_se_ve, con o sin acento o punto). Cualquier otra cosa: FALLA. */
export function leerFirma(texto: string): Revision {
  const t = texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/^[^a-z]+/, "");
  if (/^no[_ ]se[_ ]ve/.test(t)) return { resultado: "no_se_ve", nota: "No se ve la firma en su INE" };
  if (/^si\b/.test(t)) return { resultado: "se_parece", nota: "Coincide" };
  if (/^no\b/.test(t)) return { resultado: "no_se_parece", nota: "No coincide" };
  return FALLA;
}
