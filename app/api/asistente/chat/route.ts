import { APIError, APIUserAbortError } from "@anthropic-ai/sdk";
import { correrConClaude, FallaChat, responderChat } from "@/lib/asistente-ia/chat";
import { cargarHoy, llamadasHoy } from "@/lib/asistente-ia/historial";
import type { Ctx, Propuesta } from "@/lib/asistente-ia/tipos";
import { diaLaboral } from "@/lib/reglas/asistencia";
import { createClient } from "@/lib/supabase/server";
import { requireModule, type Tenant } from "@/lib/tenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const err = (error: string, status: number) => Response.json({ error }, { status });
const armarCtx = async (tenant: Tenant): Promise<Ctx> => ({
  tenant,
  db: await createClient(),
  hoy: diaLaboral(Date.now(), tenant.restaurant.settings.timezone),
});

/** La plática de hoy. */
export async function GET(req: Request) {
  // Fuera de try/catch: redirect() y notFound() lanzan errores que Next debe ver.
  const tenant = await requireModule(new URL(req.url).searchParams.get("slug") ?? "", "actividad");
  if (tenant.membership.role !== "dueno") return err("No tienes permiso.", 403);
  const filas = await cargarHoy(await armarCtx(tenant));
  return Response.json({
    mensajes: filas.map((f) => {
      const a = f.de === "accion" ? (f.accion as Propuesta | null) : null;
      return { id: f.id, de: f.de, lineas: f.texto.split("\n"), ...(a && { accion: { texto: a.texto, detalle: a.detalle, estado: f.estado } }) };
    }),
  });
}

export async function POST(req: Request) {
  const body: { slug?: unknown; texto?: unknown } | null = await req.json().catch(() => null);
  const texto = typeof body?.texto === "string" ? body.texto.trim() : "";
  if (!texto || texto.length > 1000) return err("Escribe tu pregunta (máximo 1000 letras).", 400);

  // Fuera de try/catch: redirect() y notFound() lanzan errores que Next debe ver.
  const tenant = await requireModule(String(body?.slug ?? ""), "actividad");
  if (tenant.membership.role !== "dueno") return err("No tienes permiso.", 403);
  if (!process.env.ANTHROPIC_API_KEY) return err("El asistente no está configurado.", 503);

  try {
    const ctx = await armarCtx(tenant);
    // Si el historial no se puede leer, llamadasHoy lanza y no se llama al modelo (502).
    if ((await llamadasHoy(ctx)) >= 200) return err("Ya se usó el asistente 200 veces hoy. Sigue mañana.", 429);
    return Response.json(await responderChat(ctx, texto, correrConClaude()));
  } catch (e) {
    // Solo el tipo: nunca el texto de Andrés, la key ni el cuerpo del error. El único abort es el tiempo límite.
    const tipo =
      e instanceof FallaChat ? e.message : e instanceof APIUserAbortError ? "tiempo" : e instanceof APIError ? `api ${e.status ?? "red"}` : "error";
    console.error("asistente", tipo);
    return err("No pude contestar. Intenta de nuevo.", 502);
  }
}
