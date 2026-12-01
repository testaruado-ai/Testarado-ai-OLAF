// Prueba la firma contra la INE como la app: Claude Sonnet, mismas imágenes, mismo prompt y misma lectura (lib/ia/firma.ts y firma-reglas.ts).
// No importa firma.ts (es server-only): repite aquí sus pasos de sharp. Nunca imprime llaves.
// Uso, desde plataforma/:  node --env-file=.env.local scripts/probar-firma.mjs <ine.jpg> <firma.png>
import { readFile } from "node:fs/promises";
import Anthropic from "@anthropic-ai/sdk";
import sharp from "sharp";
import { leerFirma, MAX_TOKENS_FIRMA, PROMPT_FIRMA } from "../lib/ia/firma-reglas.ts";

const [inePath, firmaPath] = process.argv.slice(2);
if (!inePath || !firmaPath) {
  console.error("Uso: node --env-file=.env.local scripts/probar-firma.mjs <ine.jpg> <firma.png>");
  process.exit(1);
}
if (!process.env.ANTHROPIC_API_KEY) {
  console.error("Falta ANTHROPIC_API_KEY");
  process.exit(1);
}

// Igual que prepararIne + acercamientoFirma y la firma a 400 de ancho.
const ine = await sharp(await readFile(inePath)).rotate().resize(1600, 1600, { fit: "inside" }).normalize().sharpen().jpeg({ quality: 85 }).toBuffer();
const { width = 0, height = 0 } = await sharp(ine).metadata();
const top = Math.round(height * 0.6);
const zona = await sharp(await sharp(ine).extract({ left: 0, top, width: Math.round(width * 0.45), height: height - top }).toBuffer())
  .resize({ width: 600 }).normalize().sharpen().jpeg({ quality: 85 }).toBuffer();
const firma = await sharp(await readFile(firmaPath)).resize({ width: 400, withoutEnlargement: true }).png().toBuffer();
const img = (media_type, b) => ({ type: "image", source: { type: "base64", media_type, data: b.toString("base64") } });

const t = Date.now();
try {
  const m = await new Anthropic().messages.create({
    model: "claude-sonnet-5-5",
    max_tokens: MAX_TOKENS_FIRMA,
    thinking: { type: "between_tools" },
    output_config: { effort: "low" },
    messages: [{ role: "user", content: [img("image/png", firma), img("image/jpeg", zona), { type: "text", text: PROMPT_FIRMA }] }],
  });
  const texto = m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const r = m.stop_reason === "refusal" ? { resultado: "no_se_ve", nota: "Se negó" } : leerFirma(texto);
  console.log(`${Date.now() - t} ms  ${JSON.stringify(texto)} → ${r.resultado} (${r.nota})  tokens: ${m.usage.input_tokens} entrada, ${m.usage.output_tokens} salida`);
} catch (e) {
  console.log(`Falló (${e?.status ?? e?.name ?? "error"})`); // sin detalle: podría traer datos de la petición
}
