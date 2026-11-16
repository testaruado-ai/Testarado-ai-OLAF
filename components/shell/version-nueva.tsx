"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { esNueva } from "@/lib/version";

const CADA = 5 * 60 * 1000;
const RECIEN = "version_actualizada";

/**
 * Avisa sin interrumpir cuando ya hay una versión publicada más nueva que la abierta.
 * Nunca recarga sola: la persona toca "Actualizar" cuando termina lo que está haciendo.
 */
export function VersionNueva({ actual }: { actual: string }) {
  useEffect(() => {
    // Un momento después de cargar: el Toaster se monta después de este efecto y perdería el aviso.
    const listo = window.setTimeout(() => {
      try {
        if (!sessionStorage.getItem(RECIEN)) return;
        sessionStorage.removeItem(RECIEN);
        toast.success("Estás en la última versión");
      } catch {}
    }, 300);

    let avisado = false;
    async function revisar() {
      if (avisado || document.visibilityState !== "visible") return;
      try {
        const { v } = await (await fetch("/api/version", { cache: "no-store" })).json();
        if (!esNueva(actual, v)) return;
        avisado = true;
        toast("Hay una versión nueva", {
          id: "version-nueva",
          description: "Actualiza cuando termines lo que estás haciendo.",
          duration: Infinity,
          action: { label: "Actualizar", onClick: actualizar },
        });
      } catch {} // sin red o sesión vencida: se intenta en la siguiente vuelta
    }
    const t = setInterval(revisar, CADA);
    document.addEventListener("visibilitychange", revisar);
    return () => {
      clearTimeout(listo);
      clearInterval(t);
      document.removeEventListener("visibilitychange", revisar);
    };
  }, [actual]);
  return null;
}

function actualizar() {
  toast.loading("Actualizando…", { id: "version-nueva" });
  try {
    sessionStorage.setItem(RECIEN, "1");
  } catch {}
  setTimeout(() => location.reload(), 600);
}
