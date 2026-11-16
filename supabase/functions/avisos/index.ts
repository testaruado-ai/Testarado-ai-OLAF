// Edge Function `avisos`: manda los avisos pendientes (push = true y push_sent_at null) como Web Push.
// La llama pg_cron cada 5 min. Usa la llave maestra y las llaves VAPID (solo existen en el entorno de la función).
// Nunca registra endpoints, llaves ni el contenido de los avisos: solo códigos de estado.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { error: "Método no permitido" });

  const pub = Deno.env.get("VAPID_PUBLIC_KEY");
  const priv = Deno.env.get("VAPID_PRIVATE_KEY");
  const subject = Deno.env.get("VAPID_SUBJECT");
  if (!pub || !priv || !subject) return json(503, { error: "Faltan llaves" });

  try {
    webpush.setVapidDetails(subject, pub, priv);
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { data: avisos, error } = await db
      .from("notificaciones")
      .select("id, user_id, tipo, titulo, cuerpo, url, created_at")
      .eq("push", true)
      .is("push_sent_at", null)
      .order("created_at")
      .limit(200);
    if (error) throw error;

    let enviados = 0, marcados = 0, borradas = 0;
    const now = Date.now();

    for (const a of avisos ?? []) {
      // Reclamar antes de mandar: si otra corrida ya lo tomó, no regresa fila.
      const { data: tomado, error: claimErr } = await db
        .from("notificaciones")
        .update({ push_sent_at: new Date().toISOString() })
        .eq("id", a.id)
        .is("push_sent_at", null)
        .select("id");
      if (claimErr) {
        console.error("reclamar aviso: error");
        continue;
      }
      if (!tomado?.length) continue;
      marcados++;
      // Avisos viejos ya no sirven (entrada/salida: 1 h; los demás: 1 día): reclamados, no se mandan.
      const vigencia = a.tipo === "entrada" || a.tipo === "salida" ? HOUR_MS : DAY_MS;
      if (now - new Date(a.created_at).getTime() > vigencia) continue;

      const { data: subs, error: subsErr } = await db
        .from("push_subscriptions")
        .select("id, endpoint, p256dh, auth")
        .eq("user_id", a.user_id);
      if (subsErr) {
        console.error("suscripciones: error");
        const { error: soltarErr } = await db.from("notificaciones").update({ push_sent_at: null }).eq("id", a.id); // se reintenta
        if (soltarErr) console.error("liberar aviso: error");
        marcados--;
        continue;
      }
      const sep = a.url.includes("?") ? "&" : "?";
      const payload = JSON.stringify({ title: a.titulo, body: a.cuerpo, url: `${a.url}${sep}aviso=${a.id}` });
      await Promise.allSettled((subs ?? []).map(async (s) => {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload,
            { TTL: 3600, timeout: 10000, urgency: "high" },
          );
          enviados++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) {
            await db.from("push_subscriptions").delete().eq("id", s.id);
            borradas++;
          } else {
            console.error("push falló, código:", code ?? "desconocido");
          }
        }
      }));
    }
    return json(200, { enviados, marcados, borradas });
  } catch (_e) {
    console.error("avisos: error interno");
    return json(500, { error: "Error interno" });
  }
});
