"use client";

import { useEffect } from "react";

/**
 * Respaldo del script en línea de la entrada: cuando se llega a "/" desde un enlace de la app (no al abrirla),
 * React no ejecuta scripts y la pantalla de arranque se quedaría fija. Aquí el salto se hace al montar.
 */
export function Saltar({ a }: { a: string }) {
  useEffect(() => {
    location.replace(a);
  }, [a]);
  return null;
}
