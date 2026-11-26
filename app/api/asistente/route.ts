import { responder } from "@/lib/asistente";
import { guardarRapida } from "@/lib/asistente-ia/historial";
import { PREGUNTAS, TEMAS, type PreguntaId } from "@/lib/asistente-temas";
import { diaLaboral } from "@/lib/reglas/asistencia";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const err = (error: string, status: number) => Response.json({ error }, { status });
const esDeIA = (id: string) => id.startsWith("resumen_");

/** Preguntas del chat sin IA: reglas y datos directos. Los resúmenes con IA van por /api/resumen/bot. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const id = q.get("q") ?? "";

  // Fuera de try/catch: redirect() y notFound() lanzan errores que Next debe ver.
  const tenant = await requireModule(q.get("slug") ?? "", "actividad");
  if (tenant.membership.role !== "dueno") return err("No tienes permiso.", 403);
  if (!PREGUNTAS.includes(id as PreguntaId) || esDeIA(id)) return err("Pregunta desconocida.", 400);

  try {
    const r = await responder(tenant, id as Parameters<typeof responder>[1]);
    const etiqueta = TEMAS.flatMap((t) => t.preguntas).find((p) => p.id === id)?.label ?? id;
    const cuerpo = r.lineas.length ? r.lineas : r.vacio ? [r.vacio] : [];
    const saludo = await guardarRapida(
      async () => ({ tenant, db: await createClient(), hoy: diaLaboral(Date.now(), tenant.restaurant.settings.timezone) }),
      etiqueta,
      cuerpo,
    );
    return Response.json(saludo ? { ...r, lineas: [saludo, ...cuerpo] } : r);
  } catch {
    console.error("asistente", "error");
    return err("No pude revisar eso.", 500);
  }
}
