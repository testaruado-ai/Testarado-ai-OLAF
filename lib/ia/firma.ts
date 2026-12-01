import "server-only";
import sharp from "sharp";
import { imagen, preguntarClaude } from "./claude";
import { FALLA, leerFirma, MAX_TOKENS_FIRMA, PROMPT_FIRMA, type Revision } from "./firma-reglas";

/** La INE derecha según su EXIF (las del iPhone vienen giradas), con el lado largo en 1600, más contraste y nitidez: de aquí se recorta la firma. */
export async function prepararIne(ine: Buffer): Promise<Buffer> {
  return sharp(ine).rotate().resize(1600, 1600, { fit: "inside" }).normalize().sharpen().jpeg({ quality: 85 }).toBuffer();
}

/** Acercamiento a la zona de la firma de la credencial ya derecha (abajo a la izquierda, bajo la foto), a 600 de ancho: basta y gasta poco. */
export async function acercamientoFirma(ine: Buffer): Promise<Buffer> {
  const { width = 0, height = 0 } = await sharp(ine).metadata();
  const top = Math.round(height * 0.6);
  const zona = await sharp(ine).extract({ left: 0, top, width: Math.round(width * 0.45), height: height - top }).toBuffer();
  return sharp(zona).resize({ width: 600 }).normalize().sharpen().jpeg({ quality: 85 }).toBuffer();
}

/** Firma dibujada (PNG) contra la zona de la firma de su INE (foto tal cual del bucket), con Claude. Sin llave, foto que no abre o IA caída: FALLA; no lanza. */
export async function compararFirma(firma: Buffer, ine: Buffer): Promise<Revision> {
  try {
    const [f, zona] = await Promise.all([
      sharp(firma).resize({ width: 400, withoutEnlargement: true }).png().toBuffer(),
      prepararIne(ine).then(acercamientoFirma),
    ]);
    const texto = await preguntarClaude([imagen("image/png", f), imagen("image/jpeg", zona), { type: "text", text: PROMPT_FIRMA }], MAX_TOKENS_FIRMA);
    return texto === null ? FALLA : leerFirma(texto);
  } catch {
    return FALLA;
  }
}
