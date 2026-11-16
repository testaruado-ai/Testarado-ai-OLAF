import { slugValido } from "@/lib/qr";

/**
 * Modo QR: el aparato donde el dueño abre "Mostrar QR de asistencia" queda bloqueado en esa pantalla
 * (lo revisa proxy.ts en cada página) hasta que alguien escribe la contraseña del dueño en "Salir".
 * La galleta guarda el restaurante. No es httpOnly: no protege la sesión, solo la navegación, y con
 * herramientas de desarrollador se podría borrar igual.
 */
export const KIOSCO = "kiosco_qr";
export const KIOSCO_EDAD = 400 * 24 * 60 * 60; // lo más largo que aceptan los navegadores: no se suelta al reiniciar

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
