import sharp from "sharp";
import { imagen, preguntarClaude } from "@/lib/ia/claude";
import { avisoIne, ESQUEMA_INE, MAX_TOKENS_INE, PROMPT_INE, SIN_AVISO } from "@/lib/ia/ine-reglas";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const err = (error: string, status: number) => Response.json({ error }, { status });

/** Revisa con IA si la foto de la INE recién subida sirve: que sea INE, del lado correcto, completa y (en el frente) con la firma visible. */
export async function POST(req: Request) {
  let body: { slug?: unknown; path?: unknown; lado?: unknown };
  try {
    body = await req.json();
  } catch {
    return err("Pedido mal formado.", 400);
  }
  const lado = body?.lado;
  if (lado !== "frente" && lado !== "vuelta") return err("Lado inválido.", 400);

  // Fuera de try/catch por redirect()/notFound(). Solo el dueño sube INE; el rol se revisa antes de gastar en IA.
  const { restaurant, membership } = await requireModule(String(body?.slug ?? ""), "ajustes");
  if (membership.role !== "dueno") return err("No tienes permiso.", 403);
  const path = String(body?.path ?? "");
  if (!path.startsWith(`${restaurant.id}/`)) return err("Foto inválida.", 400);

  // Con la sesión del dueño: la RLS del bucket privado le deja leer las INE de su restaurante.
  const { data } = await (await createClient()).storage.from("ine").download(path);
  if (!data) return err("No se pudo abrir la foto.", 404);

  try {
    // rotate() la endereza según su EXIF; 1000 px de lado largo alcanza para ver si está completa y con firma, y gasta poco.
    const jpg = await sharp(Buffer.from(await data.arrayBuffer()))
      .rotate()
      .resize(1000, 1000, { fit: "inside", withoutEnlargement: true })
      .jpeg()
      .toBuffer();
    const texto = await preguntarClaude([imagen("image/jpeg", jpg), { type: "text", text: PROMPT_INE }], MAX_TOKENS_INE, { type: "json_schema", schema: ESQUEMA_INE });
    return Response.json(texto === null ? SIN_AVISO : avisoIne(JSON.parse(texto), lado));
  } catch {
    // IA caída, JSON cortado o foto que sharp no abre: no estorba.
    return Response.json(SIN_AVISO);
  }
}
