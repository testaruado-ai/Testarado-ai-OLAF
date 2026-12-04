import { createHash } from "node:crypto";
import { ESQUEMA_BOT, hechos, limpio, paraIA, sistemaBot, validarBot } from "@/lib/ia/bot";
import { guardarRapida } from "@/lib/asistente-ia/historial";
import { generarJSON, IAError } from "@/lib/ia/gemini";
import { diaLaboral } from "@/lib/reglas/asistencia";
import { armarResumen, porRevisar } from "@/lib/resumen";
import { mueve, semanaFrases, vaBien } from "@/lib/resumen-reglas";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // más que la espera a Gemini con su reintento (30 s + 25 s)

// Súbela al cambiar sistemaBot o ESQUEMA_BOT.
const VERSION = "v5:";

const err = (error: string, status: number) => Response.json({ error }, { status });

// Caché vieja o dañada: se ignora y cuenta como no guardada.
const deCache = (t: string) => {
  try {
    const o = JSON.parse(t);
    return Array.isArray(o?.revisar) && Array.isArray(o?.bien) ? o : null;
  } catch {
    return null;
  }
};

export async function POST(req: Request) {
  const body: { slug?: unknown; dia?: unknown; semana?: unknown; precarga?: unknown } | null = await req.json().catch(() => null);

  // Fuera de try/catch: redirect() y notFound() lanzan errores que Next debe ver.
  const tenant = await requireModule(String(body?.slug ?? ""), "actividad");
  const { restaurant, membership } = tenant;
  if (membership.role !== "dueno") return err("No tienes permiso.", 403);
  // Solo los últimos 7 días laborales: cada otro día costaría una llamada más.
  const hoy = diaLaboral(Date.now(), restaurant.settings.timezone);
  const dia = body?.dia;
  const semana = body?.semana === true;
  // Semana: siempre los 7 días que terminan ayer (sin hoy), así hay una sola huella por semana.
  const validos = semana ? [mueve(hoy, -1)] : Array.from({ length: 8 }, (_, i) => mueve(hoy, -i));
  if (typeof dia !== "string" || !validos.includes(dia)) return err("Día inválido.", 400);
  const abierto = (d: string) => !restaurant.settings.closed_weekdays.includes(new Date(`${d}T00:00:00Z`).getUTCDay() || 7);
  if (!semana && !abierto(dia)) return Response.json({ cerrado: true });

  try {
    const supabase = await createClient();
    // Respuesta con contenido: queda en el historial del chat y lleva el saludo si es la primera del día.
    // La precarga al abrir el chat solo calienta la caché: Andrés no la ve, así que no se guarda ni gasta el saludo.
    const dar = async (o: { linea?: string | null; revisar: string[]; bien: string[] }) => {
      if (body?.precarga === true) return Response.json(o);
      const etiqueta = semana ? "Resumen de la semana" : dia === hoy ? "Resumen de hoy" : "Resumen de ayer";
      const saludo = await guardarRapida(() => ({ tenant, db: supabase, hoy }), etiqueta, [...(o.linea ? [o.linea] : []), ...o.revisar, ...o.bien]);
      return Response.json(saludo ? { ...o, saludo } : o);
    };
    let f: { revisar: string[]; bien: string[] };
    if (semana) {
      // La semana son días ya cerrados: si ya hay una guardada con esta versión, sale directo sin recalcular 7 días.
      // shortcut: un corte subido tarde no cambia la semana ya guardada; recalcular si eso llega a importar.
      const { data: prev, error: e0 } = await supabase.from("resumen_bot").select("texto").eq("restaurant_id", restaurant.id).eq("dia", dia)
        .like("huella", `${VERSION}semana:%`).gte("created_at", new Date(Date.now() - 3_600_000).toISOString()).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (e0) throw e0;
      const ya = prev && deCache(prev.texto);
      if (ya) return dar(ya);
      const dias = Array.from({ length: 7 }, (_, i) => mueve(dia, i - 6)).filter(abierto);
      const rs = await Promise.all(dias.map((d) => armarResumen(supabase, restaurant, d)));
      // Solo días con venta de ambas semanas, para comparar lo mismo.
      const ventas = rs.flatMap((r) => (r.venta?.pasada != null ? [{ total: r.venta.total, pasada: r.venta.pasada }] : []));
      f = semanaFrases(rs, {
        actual: ventas.reduce((s, x) => s + x.total, 0),
        anterior: ventas.length ? ventas.reduce((s, x) => s + x.pasada, 0) : null,
      });
    } else {
      const r = await armarResumen(supabase, restaurant, dia);
      f = { revisar: porRevisar(r), bien: vaBien(r) };
    }
    // Sin nada que contar no se gasta una llamada.
    if (!f.revisar.length && !f.bien.length) return Response.json({ vacio: true });

    const h = hechos(f.revisar, f.bien);
    // La versión del prompt va en la huella: al cambiar el prompt, las respuestas viejas nunca coinciden.
    const huella = (semana ? `${VERSION}semana:` : "") + createHash("sha256").update(VERSION + JSON.stringify(h)).digest("hex");
    const { data: hit, error } = await supabase.from("resumen_bot").select("texto").eq("restaurant_id", restaurant.id).eq("dia", dia).eq("huella", huella).maybeSingle();
    if (error) throw error;
    const guardado = hit && deCache(hit.texto);
    if (guardado) return dar(guardado);

    // Hechos iguales del mismo día = una sola llamada a Gemini.
    const nombre = membership.display_name?.trim().split(/\s+/)[0];
    const resp = await generarJSON<unknown>([{ text: (semana ? "HECHOS de la semana: " : "HECHOS del día: ") + JSON.stringify(paraIA(h)) }], ESQUEMA_BOT, {
      system: sistemaBot(nombre ? limpio(nombre) : null, limpio(restaurant.name)),
      maxTokens: 512, // el pensamiento "low" cuenta dentro del límite: con 120 se cortaba (MAX_TOKENS)
    }).catch((e) => {
      if (e instanceof IAError) return undefined; // JSON.parse nunca da undefined: marca el fallo
      throw e;
    });
    const v = validarBot(resp, h);
    // Semana: no hay a dónde mandar el "y N más" (Actividad es del día), así que salen todas, las elegidas primero.
    const out = semana
      ? { ...v, revisar: [...v.revisar, ...f.revisar.filter((t) => !v.revisar.includes(t))], mas: 0 }
      : { ...v, mas: Math.max(0, f.revisar.length - v.revisar.length) };
    // Gemini falló: primeras 3 sin línea y no se guarda (la próxima vez reintenta).
    // Si contestó, se guarda aunque la línea no pase: misma huella = nunca dos llamadas.
    if (resp === undefined) console.error("resumen_bot", "ia");
    else {
      const { error: e } = await supabase.from("resumen_bot").insert({ restaurant_id: restaurant.id, dia, huella, texto: JSON.stringify(out) });
      // 23505: otra pestaña ya guardó la misma huella; no es error.
      if (e && e.code !== "23505") console.error("resumen_bot", e.code); // solo el código; sin caché la próxima vez vuelve a llamar
    }
    return dar(out);
  } catch {
    console.error("resumen_bot", "error");
    return err("No pude preparar el resumen.", 500);
  }
}
