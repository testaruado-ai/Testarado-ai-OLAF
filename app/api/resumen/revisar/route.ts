import { diaLaboral } from "@/lib/reglas/asistencia";
import { armarResumen, porRevisar } from "@/lib/resumen";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const err = (error: string, status: number) => Response.json({ error }, { status });

/** "¿Qué reviso?" del chat: las reglas fijas, sin IA. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const dia = q.get("dia") ?? "";

  // Fuera de try/catch: redirect() y notFound() lanzan errores que Next debe ver.
  const { restaurant, membership } = await requireModule(q.get("slug") ?? "", "actividad");
  if (membership.role !== "dueno") return err("No tienes permiso.", 403);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || Number.isNaN(Date.parse(`${dia}T00:00:00Z`)) || dia > diaLaboral(new Date().getTime(), restaurant.settings.timezone)) return err("Día inválido.", 400);

  try {
    return Response.json({ revisar: porRevisar(await armarResumen(await createClient(), restaurant, dia)) });
  } catch {
    console.error("resumen_revisar", "error");
    return err("No se pudo revisar el día.", 500);
  }
}
