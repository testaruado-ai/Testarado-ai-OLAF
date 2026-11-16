"use client";

import { useEffect } from "react";
import { resincronizarSuscripcion } from "@/lib/push";
import { type BeforeInstallPromptEvent, setInstalar } from "@/lib/instalar";

/** Registra el service worker y guarda el aviso de instalacion de Android. */
export function RegistrarSw() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    if ("Notification" in window && Notification.permission === "granted") void resincronizarSuscripcion();
    const antes = (e: Event) => {
      e.preventDefault();
      setInstalar(e as BeforeInstallPromptEvent);
    };
    const instalada = () => setInstalar(null);
    window.addEventListener("beforeinstallprompt", antes);
    window.addEventListener("appinstalled", instalada);
    return () => {
      window.removeEventListener("beforeinstallprompt", antes);
      window.removeEventListener("appinstalled", instalada);
    };
  }, []);
  return null;
}
