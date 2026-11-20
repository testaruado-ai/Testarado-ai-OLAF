"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { conLimite, ENVIAR_EVENTO, esErrorDeNegocio, leerPendientes, quitarPendiente, senalLimite, vencida } from "@/lib/pendientes";
import { createClient } from "@/lib/supabase/client";

const hhmm = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date(ms));

let enviando = false; // respaldo cuando no hay navigator.locks

/** Sin interfaz: manda las marcas guardadas sin señal cuando hay red. */
export function EnviarPendientes({ restaurantId, slug, timezone }: { restaurantId: string; slug: string; timezone: string }) {
  const router = useRouter();

  useEffect(() => {
    async function enviar(): Promise<{ enviadas: number; sinRed: boolean }> {
      let enviadas = 0;
      for (const p of leerPendientes(slug)) {
        const h = hhmm(p.at, timezone);
        if (vencida(p, Date.now())) {
          quitarPendiente(p);
          toast.error(`Tu marca de las ${h} tiene más de 30 minutos y no se envió. Avísale a tu jefe.`);
          continue;
        }
        try {
          const signal = senalLimite();
          const { data, error } = await conLimite(
            createClient()
              .rpc("marcar_asistencia_sin_senal", { p_restaurant: restaurantId, p_codigo: p.codigo, p_at: new Date(p.at).toISOString(), p_confirmada: p.confirmada })
              .abortSignal(signal),
            signal,
          );
          // Solo P0001 (regla de negocio) descarta la marca; cualquier otro error (sin red, sesión vencida, función ausente) deja el resto para después.
          if (error && !esErrorDeNegocio(error)) return { enviadas, sinRed: true };
          quitarPendiente(p);
          if (error) toast.error(error.message);
          else {
            enviadas++;
            toast.success(`Marca enviada: ${data?.[0]?.kind === "salida" ? "salida" : "entrada"} de las ${h} (sin señal).`);
          }
        } catch {
          return { enviadas, sinRed: true };
        }
      }
      return { enviadas, sinRed: false };
    }

    async function correr(manual = false) {
      let r = { enviadas: 0, sinRed: false };
      if (navigator.locks) {
        r = (await navigator.locks.request("asistencia-pendientes", enviar)) as typeof r;
      } else if (!enviando) {
        enviando = true;
        try {
          r = await enviar();
        } finally {
          enviando = false;
        }
      }
      if (r.enviadas > 0) router.refresh();
      if (manual && r.sinRed) toast.error("Sigue sin señal. Se enviará sola cuando vuelva.");
    }

    const onVisible = () => {
      if (document.visibilityState === "visible") void correr();
    };
    const onOnline = () => void correr();
    // El botón "Enviar ahora" manda detail.manual; el envío automático tras guardar una marca no avisa.
    const onEnviar = (e: Event) => void correr((e as CustomEvent<{ manual?: boolean } | null>).detail?.manual === true);
    void correr();
    window.addEventListener("online", onOnline);
    window.addEventListener(ENVIAR_EVENTO, onEnviar);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener(ENVIAR_EVENTO, onEnviar);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [restaurantId, slug, timezone, router]);

  return null;
}
