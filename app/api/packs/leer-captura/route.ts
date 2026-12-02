import { IAError, leerReservaciones } from "@/lib/ia/gemini";
import { requireModule } from "@/lib/tenant";
import { archivoCaptura, puedeSubir } from "./reglas";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const err = (error: string, status: number) => Response.json({ error }, { status });
const SUBE = "Sube una foto, un PDF o un .md de 4 MB o menos.";

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return err(SUBE, 400);
  }
  const f = form.get("archivo");
  if (!(f instanceof File) || !archivoCaptura(f)) return err(SUBE, 400);

  // "inicio" lo ven todos los roles; el permiso real es puedeSubir. Fuera de try/catch por redirect()/notFound().
  const { membership } = await requireModule(String(form.get("slug") ?? ""), "inicio");
  if (!puedeSubir(membership.role)) return err("No tienes permiso.", 403);

  try {
    const base64 = Buffer.from(await f.arrayBuffer()).toString("base64");
    return Response.json({ reservas: await leerReservaciones(f.type, base64) });
  } catch (e) {
    if (e instanceof IAError && e.tipo === "sin-llave") return err("La lectura con IA no está configurada.", 503);
    return err("No se pudo leer el archivo. Intenta de nuevo.", 502);
  }
}
