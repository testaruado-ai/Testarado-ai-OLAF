import { createClient } from "@/lib/supabase/client";

export type EstadoAvisos = "no_soportado" | "iphone_sin_instalar" | "bloqueado" | "activo" | "inactivo";

/** Llave VAPID base64url -> bytes para pushManager.subscribe. */
export function base64UrlABytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

/** En iPhone las notificaciones solo existen con la app instalada en pantalla de inicio. */
// iPadOS Safari se anuncia como "Macintosh": se distingue por la pantalla tactil.
export const iphoneSinInstalar = (ua: string, standalone: boolean, maxTouchPoints = 0) =>
  (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)) && !standalone;

export async function estadoAvisos(): Promise<EstadoAvisos> {
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (iphoneSinInstalar(
      navigator.userAgent,
      standalone || matchMedia("(display-mode: standalone)").matches,
      navigator.maxTouchPoints,
    ))
    return "iphone_sin_instalar";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
    return "no_soportado";
  if (Notification.permission === "denied") return "bloqueado";
  if (Notification.permission !== "granted") return "inactivo";
  // Con permiso y suscripción, se vuelve a guardar: así el aparato sigue a quien tiene la sesión.
  return (await resincronizarSuscripcion()) ? "activo" : "inactivo";
}

async function guardar(sub: PushSubscription): Promise<boolean> {
  const { endpoint, keys } = sub.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) return false;
  const { error } = await createClient().rpc("guardar_suscripcion", {
    p_endpoint: endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
  });
  return !error;
}

/** Guarda de nuevo la suscripción existente de este aparato en la cuenta actual (idempotente). */
export async function resincronizarSuscripcion(): Promise<boolean> {
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    return sub ? await guardar(sub) : false;
  } catch {
    return false;
  }
}

/** Solo rutas internas: lo que el navegador resuelve a otro origen cae al inicio del restaurante. */
export function urlInterna(url: string, slug: string, origin: string) {
  try {
    const u = new URL(url, origin);
    if (u.origin === origin) return u.pathname + u.search + u.hash;
  } catch {}
  return `/${slug}`;
}

/** Llamar desde un toque del usuario: iOS exige un gesto para pedir el permiso. */
export async function activarAvisos(vapidPublica: string): Promise<"activo" | "inactivo" | "bloqueado" | "error"> {
  try {
    const permiso = await Notification.requestPermission();
    if (permiso === "denied") return "bloqueado";
    if (permiso !== "granted") return "inactivo"; // cerro el aviso sin decidir
    // ready no resuelve nunca si el registro fallo.
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, no) => setTimeout(() => no(new Error("sw timeout")), 10_000)),
    ]);
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlABytes(vapidPublica) as BufferSource,
    });
    return (await guardar(sub)) ? "activo" : "error";
  } catch {
    return "error";
  }
}
