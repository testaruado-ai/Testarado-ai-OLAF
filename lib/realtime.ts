import { useEffect, useEffectEvent, useId } from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

/** Evento de ventana: el asistente hizo algo y las pantallas abiertas vuelven a pedir sus datos. */
export const ACTUALIZA = "olaf:actualiza";

let canales = 0;
// Una sola espera de sesion para todos los hooks montados juntos: cada setAuth() nuevo deja sin token
// a los anteriores (se descartan por generacion), y esos canales se unirian como anonimos.
let authListo: Promise<void> | null = null;

/**
 * Escucha cambios en vivo de `table` para un restaurante. Se limpia al desmontar.
 * `onResync` corre al volver a la pestaña (p. ej. tras bloquear el iPhone) y cuando el canal se reconecta:
 * los eventos de mientras se perdieron, asi que hay que volver a leer.
 */
export function useRealtime(
  table: string,
  restaurantId: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onChange: (payload: RealtimePostgresChangesPayload<any>) => void,
  onResync?: () => void,
) {
  const id = useId();
  // Siempre llama al onChange mas reciente sin volver a suscribirse en cada render.
  const handle = useEffectEvent(onChange);
  const resync = useEffectEvent(() => onResync?.());

  useEffect(() => {
    const supabase = createClient();
    let joined = false;
    let vivo = true;
    // Nombre unico por suscripcion: channel() regresa el canal existente con el mismo nombre, y en desarrollo
    // (StrictMode) el segundo montaje recibia el canal que el primero estaba cerrando y se quedaba sin eventos.
    const channel = supabase
      .channel(`${table}:${restaurantId}:${id}:${++canales}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `restaurant_id=eq.${restaurantId}` },
        (payload) => handle(payload),
      );
    // Al cargar la pagina la sesion llega despues: sin esperarla, el canal se une como anonimo y la RLS
    // no deja pasar ningun evento hasta que se renueva la sesion (~1 h).
    authListo ??= supabase.realtime.setAuth().catch(() => {}).finally(() => {
      authListo = null;
    });
    void authListo.then(() => {
      if (!vivo) return;
      channel.subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        if (joined) resync(); // reconexion, no la primera suscripcion
        joined = true;
      });
    });
    const onVisible = () => {
      if (document.visibilityState === "visible") resync();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      vivo = false;
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [table, restaurantId, id]);
}
