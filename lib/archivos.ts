/** Para el `accept` de los inputs: foto, PDF o texto (.md/.txt). Sin esto el teléfono no deja elegir PDF ni .md. */
export const ACEPTA = "image/*,application/pdf,text/plain,text/markdown,.md,.markdown,.txt";

/** Los tipos que lee la IA. Un .md o .txt va como text/plain: el iPhone a veces no le pone tipo. */
export const TIPOS_LEGIBLES = ["image/jpeg", "image/png", "image/webp", "application/pdf", "text/plain"];

/** Fotos que van tal cual. Cualquier otra (HEIC del iPhone, HEIF de Android) se convierte a JPEG en el celular antes de enviarla. */
export const fotoDirecta = (f: { type: string }) => ["image/jpeg", "image/png", "image/webp"].includes(f.type);

export function tipoLegible(f: { type: string; name: string }): string | null {
  if (TIPOS_LEGIBLES.includes(f.type)) return f.type;
  if (f.type.startsWith("image/")) return "image/jpeg";
  if (f.type.startsWith("text/") || /\.(md|markdown|txt)$/i.test(f.name)) return "text/plain";
  // Elegido desde Archivos o WhatsApp, un PDF a veces llega sin tipo.
  if (/\.pdf$/i.test(f.name)) return "application/pdf";
  return null;
}
