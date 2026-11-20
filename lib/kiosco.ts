import { slugValido } from "@/lib/qr";

/**
 * Pantalla del QR en la entrada: el dueño o un jefe toca "Mostrar QR de asistencia" y ese aparato recibe un permiso
 * que SOLO sirve para pedir el código de 2 minutos; su sesión se cierra ahí (migración 0019).
 * - PANTALLA (httpOnly): el permiso. La página no lo puede leer; solo el servidor.
 * - KIOSCO (legible): el restaurante. Lo usan proxy.ts y GuardiaQr para que el aparato no salga del QR.
 */
export const KIOSCO = "kiosco_qr";
export const PANTALLA = "pantalla_qr";
export const KIOSCO_EDAD = 400 * 24 * 60 * 60; // lo más largo que aceptan los navegadores: no se suelta al reiniciar
export const permisoValido = (t: string | undefined): t is string => !!t && /^[0-9a-f]{48}$/.test(t);

/** El restaurante bloqueado según document.cookie (guardia del navegador: pestañas ya abiertas y "atrás"). */
export function kioscoDeGalletas(galletas: string): string | null {
  const v = galletas.match(new RegExp(`(?:^|;\\s*)${KIOSCO}=([^;]*)`))?.[1];
  return v && slugValido(v) ? v : null;
}

/** A dónde mandar la página pedida si el aparato está bloqueado; null si puede abrirse. */
export function destinoEnKiosco(ruta: string, kiosco: string | undefined): string | null {
  if (!kiosco || !slugValido(kiosco)) return null;
  const base = `/pantalla-qr/${kiosco}`;
  if (ruta === base || ruta.startsWith(`${base}/`) || ruta === "/api/version" || ruta === "/sw.js") return null;
  return base;
}
