// Guarda el evento de instalacion de Android (beforeinstallprompt) para dispararlo desde un boton.
export type BeforeInstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let evento: BeforeInstallPromptEvent | null = null;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((cb) => cb());

export const getInstalar = () => evento;

export function subscribeInstalar(cb: () => void) {
  oyentes.add(cb);
  return () => {
    oyentes.delete(cb);
  };
}

export function setInstalar(e: BeforeInstallPromptEvent | null) {
  evento = e;
  avisar();
}

/** Qué ofrecer: el aviso del navegador (Android, escritorio), los pasos de iPhone, o nada si ya está instalada. */
export function modoInstalar(instalada: boolean, hayEvento: boolean, ios: boolean): "boton" | "ios" | null {
  if (instalada) return null;
  if (hayEvento) return "boton";
  return ios ? "ios" : null;
}

/** Abierta como app instalada (Android/escritorio: media query; iOS: navigator.standalone). */
export function esInstalada(
  matchMedia: (q: string) => { matches: boolean } = (q) => window.matchMedia(q),
  iosStandalone: boolean = (navigator as Navigator & { standalone?: boolean }).standalone === true,
) {
  return matchMedia("(display-mode: standalone)").matches || iosStandalone;
}
