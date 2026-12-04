"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { useRouter } from "next/navigation";
import { ACTUALIZA, useRealtime } from "@/lib/realtime";

const INICIO = ["order_items", "shortages", "inventory_counts", "actividad"];

function Escucha({ tabla, restaurantId, temas, alCambiar }: { tabla: string; restaurantId: string; temas?: string[]; alCambiar: () => void }) {
  useRealtime(
    tabla,
    restaurantId,
    (p) => {
      // `pulsos` avisa de varios temas: cada pantalla atiende solo los suyos.
      const tema = (p.new as { tema?: string } | null)?.tema;
      if (!temas || (tema && temas.includes(tema))) alCambiar();
    },
    alCambiar,
  );
  return null;
}

/**
 * Vuelve a pedir la pantalla al servidor cuando el equipo cambia algo, al volver o reconectar, o cuando el asistente
 * hizo algo (con debounce de 800 ms). `tablas`: las que se escuchan; sin decirlo, las de Inicio. Donde solo entran dueño
 * y jefes basta "actividad": ahí quedan anotados cortes, gastos, marcas del QR, descuentos y vinos. Para el personal está "pulsos"
 * (la señal de 0056), con `temas` para atender solo lo suyo.
 */
export function LiveRefresh({ restaurantId, tablas = INICIO, temas }: { restaurantId: string; tablas?: string[]; temas?: string[] }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const refresh = () => {
    // Con la app en segundo plano no se recalcula nada: al volver, useRealtime avisa y se refresca una vez.
    if (document.visibilityState !== "visible") return;
    clearTimeout(timer.current);
    // Sin red no se pide: router.refresh() acabaría recargando la página entera y se perdería lo que esté a medio llenar.
    timer.current = setTimeout(() => navigator.onLine && router.refresh(), 800);
  };
  const alAviso = useEffectEvent(refresh);
  useEffect(() => {
    const aviso = () => alAviso();
    window.addEventListener(ACTUALIZA, aviso);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener(ACTUALIZA, aviso);
    };
  }, []);
  return tablas.map((t) => <Escucha key={t} tabla={t} restaurantId={restaurantId} temas={temas} alCambiar={refresh} />);
}
