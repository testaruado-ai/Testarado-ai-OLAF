"use client";

import { useEffect } from "react";
import { kioscoDeGalletas } from "@/lib/kiosco";

/**
 * Si este aparato está en modo QR, cualquier pantalla de la app regresa al QR. Cubre lo que proxy.ts no ve
 * porque no pasa por el servidor: una pestaña que ya estaba abierta o una página restaurada al tocar "atrás".
 */
export function GuardiaQr() {
  useEffect(() => {
    const revisar = () => {
      const slug = kioscoDeGalletas(document.cookie);
      if (slug) location.replace(`/pantalla-qr/${slug}`);
    };
    revisar();
    window.addEventListener("pageshow", revisar);
    window.addEventListener("focus", revisar);
    document.addEventListener("visibilitychange", revisar);
    return () => {
      window.removeEventListener("pageshow", revisar);
      window.removeEventListener("focus", revisar);
      document.removeEventListener("visibilitychange", revisar);
    };
  }, []);
  return null;
}
