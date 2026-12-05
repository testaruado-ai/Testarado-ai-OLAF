import { IAError, leerFacturaVinos } from "@/lib/ia/gemini";
import { requireModule } from "@/lib/tenant";
import { archivoFactura, puedeSubir } from "./reglas";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const err = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return err("Sube una imagen o PDF de 4 MB o menos.", 400);
  }
  const f = form.get("archivo");
  if (!(f instanceof File) || !archivoFactura(f)) return err("Sube una imagen o PDF de 4 MB o menos.", 400);

  // Fuera de try/catch: redirect() y notFound() lanzan errores que Next debe ver.
  const { membership } = await requireModule(String(form.get("slug") ?? ""), "vinos");
  if (!puedeSubir(membership.role)) return err("No tienes permiso.", 403);

  try {
    const base64 = Buffer.from(await f.arrayBuffer()).toString("base64");
    return Response.json(await leerFacturaVinos(f.type, base64)); // { lineas, total, giro }
  } catch (e) {
    if (e instanceof IAError && e.tipo === "sin-llave") return err("La lectura con IA no está configurada.", 503);
    return err("No se pudo leer el archivo. Intenta de nuevo.", 502);
  }
}
