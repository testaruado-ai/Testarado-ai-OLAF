"use client";

import { useEffect, useRef } from "react";

/**
 * "Atrás" del celular (gesto de iPhone o botón de Android) cierra la ventana abierta, como en una app,
 * en vez de cambiar la página de fondo y dejar la ventana encima.
 * Cada ventana abierta agrega una entrada al historial; "atrás" cierra solo la de hasta arriba.
 */
const pila: { id: number; cerrar: () => void }[] = [];
let siguiente = 0;
let ignorar = 0; // "atrás" que hicimos nosotros al cerrar una ventana con su X

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    if (ignorar > 0) {
      ignorar--;
      return;
    }
    pila.pop()?.cerrar();
  });
}

/** Mientras la ventana esté abierta, "atrás" llama a `cerrar`. */
export function useAtras(cerrar: () => void) {
  const ref = useRef(cerrar);
  useEffect(() => {
    ref.current = cerrar;
  });

  useEffect(() => {
    const id = ++siguiente;
    let url = "";
    // setTimeout: en desarrollo React monta dos veces; así solo queda una entrada en el historial.
    const t = setTimeout(() => {
      url = location.href;
      history.pushState({ ...history.state, olafVentana: id }, "");
      pila.push({ id, cerrar: () => ref.current() });
    }, 0);
    return () => {
      clearTimeout(t);
      const i = pila.findIndex((v) => v.id === id);
      if (i === -1) return; // ya la cerró "atrás" (o no alcanzó a registrarse)
      pila.splice(i, 1);
      // Se cerró con la X o fuera: quitar su entrada. Si un link ya llevó a otra página, no:
      // Next copia nuestro estado a la página nueva, por eso también se compara la dirección.
      if (history.state?.olafVentana === id && location.href === url) {
        ignorar++;
        history.back();
      }
    };
  }, []);
}
