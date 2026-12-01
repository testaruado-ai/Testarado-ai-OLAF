import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/** Firmas e INE (Alex, 1 dic): Sonnet, sin thinking y con respuesta corta, para gastar lo menos posible. */
export const MODELO_CLAUDE = "claude-sonnet-5-5";

export const imagen = (media_type: "image/png" | "image/jpeg", b: Buffer): Anthropic.ImageBlockParam => ({
  type: "image",
  source: { type: "base64", media_type, data: b.toString("base64") },
});

/** Una pregunta corta con imágenes. Devuelve el texto, o null sin llave, si falla o si el modelo se niega. No lanza. */
export async function preguntarClaude(content: Anthropic.ContentBlockParam[], max_tokens: number, format?: Anthropic.JSONOutputFormat): Promise<string | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const m = await new Anthropic().messages.create(
      // between_tools = sin thinking en Sonnet 5.5 (disabled da 400); sin herramientas, no piensa nada.
      { model: MODELO_CLAUDE, max_tokens, thinking: { type: "between_tools" }, output_config: { effort: "low", format }, messages: [{ role: "user", content }] },
      // Alguien espera con el recibo en la mano: un reintento y 20 s, dentro de los 60 s de la ruta.
      { timeout: 20_000, maxRetries: 1 },
    );
    if (m.stop_reason === "refusal") return null;
    return m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  } catch (e) {
    console.error("claude", (e as { status?: number })?.status ?? "error"); // solo el código: el error podría traer datos de la petición
    return null;
  }
}
