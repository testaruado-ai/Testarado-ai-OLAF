import { IAError, leerPedido } from "@/lib/ia/gemini";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";
import { archivoValido, esArea, puedeLeer } from "./reglas";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const err = (error: string, status: number) => Response.json({ error }, { status });
const SUBE = "Sube un PDF, una foto o un .md de 4 MB o menos.";

/** Lee con IA el pedido de un área (nació para barra; sin área sigue siendo barra). */
export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return err(SUBE, 400);
  }
  const f = form.get("archivo");
  if (!(f instanceof File) || !archivoValido(f)) return err(SUBE, 400);
  const area = String(form.get("area") ?? "barra");
  if (!esArea(area)) return err("Esa área no tiene pedido.", 400);

  // Fuera de try/catch: redirect() y notFound() lanzan errores que Next debe ver.
  const { restaurant, membership } = await requireModule(String(form.get("slug") ?? ""), "pedido");
  if (!puedeLeer(membership.role, membership.areas, area)) return err("No tienes permiso.", 403);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select("name")
    .eq("restaurant_id", restaurant.id)
    .eq("area", area)
    .eq("active", true);
  if (error) return err("No se pudo leer el archivo. Intenta de nuevo.", 502);

  try {
    const base64 = Buffer.from(await f.arrayBuffer()).toString("base64");
    const productos = await leerPedido(base64, (data ?? []).map((p) => p.name), f.type, area);
    return Response.json({ productos });
  } catch (e) {
    if (e instanceof IAError && e.tipo === "sin-llave") return err("La lectura con IA no está configurada.", 503);
    return err("No se pudo leer el archivo. Intenta de nuevo.", 502);
  }
}
