import { confirmar } from "@/lib/asistente-ia/confirmar";
import { diaLaboral } from "@/lib/reglas/asistencia";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // pagar la propina va persona por persona: que no se corte a medias

const err = (error: string, status: number) => Response.json({ error }, { status });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  const body: { slug?: unknown; id?: unknown; si?: unknown } | null = await req.json().catch(() => null);
  if (typeof body?.id !== "string" || !UUID.test(body.id) || typeof body.si !== "boolean") return err("Solicitud inválida.", 400);

  // Fuera de try/catch: redirect() y notFound() lanzan errores que Next debe ver.
  const tenant = await requireModule(String(body.slug ?? ""), "actividad");
  if (tenant.membership.role !== "dueno") return err("No tienes permiso.", 403);

  try {
    const ctx = { tenant, db: await createClient(), hoy: diaLaboral(Date.now(), tenant.restaurant.settings.timezone) };
    return Response.json(await confirmar(ctx, body.id, body.si));
  } catch {
    console.error("asistente", "confirmar");
    return err("No pude confirmar. Intenta de nuevo.", 502);
  }
}
