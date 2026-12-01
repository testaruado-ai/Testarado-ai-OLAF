"use client";

import { useState, useSyncExternalStore } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { esInstalada, getInstalar, modoInstalar, setInstalar, subscribeInstalar } from "@/lib/instalar";
import { iphoneSinInstalar } from "@/lib/push";

const sinCambios = () => () => {};
// Se calcula en el navegador; en el servidor se toma como instalada para no mostrar nada.
const entorno = () =>
  esInstalada() ? "instalada" : iphoneSinInstalar(navigator.userAgent, false, navigator.maxTouchPoints) ? "ios" : "otro";

/** "Instalar app": solo en el navegador y si todavía no está instalada. */
export function useInstalar() {
  const evento = useSyncExternalStore(subscribeInstalar, getInstalar, () => null);
  const donde = useSyncExternalStore(sinCambios, entorno, () => "instalada");
  const modo = modoInstalar(donde === "instalada", !!evento, donde === "ios");
  const [pasos, setPasos] = useState(false);
  const instalar = () => {
    if (modo === "ios") return setPasos(true);
    void evento?.prompt().catch(() => {}).finally(() => setInstalar(null));
  };
  const dialogo = <PasosIphone open={pasos} onOpenChange={setPasos} />;
  return { modo, instalar, dialogo };
}

/** Botón de la barra lateral, arriba del nombre de la persona. */
export function BotonInstalar() {
  const { modo, instalar, dialogo } = useInstalar();
  if (!modo) return null;
  return (
    <>
      <Button variant="outline" className="h-11 w-full gap-2 rounded-xl" onClick={instalar}>
        <Download className="size-5" strokeWidth={1.75} aria-hidden />
        Instalar app
      </Button>
      {dialogo}
    </>
  );
}

function PasosIphone({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Instalar en tu iPhone</DialogTitle>
          <DialogDescription>Así la abres como app y recibes los avisos.</DialogDescription>
        </DialogHeader>
        {/* iPhone no deja instalar con un botón: Apple solo lo permite desde Compartir. */}
        <ol className="grid list-decimal gap-2 pl-5 text-sm">
          <li>
            Abre esta página en <strong>Safari</strong>. Si llegaste desde WhatsApp, toca el botón para abrirla en Safari, o copia la liga y pégala ahí.
          </li>
          <li>
            Toca <strong>Compartir</strong> (el cuadro con la flecha hacia arriba). En los iPhone más nuevos está dentro del botón <strong>•••</strong>, abajo a la derecha.
          </li>
          <li>
            Baja y toca <strong>Agregar a inicio</strong>.
          </li>
          <li>
            Si aparece <strong>Abrir como app web</strong>, déjalo prendido. Toca <strong>Agregar</strong>.
          </li>
          <li>Abre OLAF desde el ícono de tu pantalla de inicio y activa los avisos.</li>
        </ol>
        <p className="text-xs text-muted-foreground">En Chrome también se puede: Compartir (arriba) → Agregar a la pantalla de inicio.</p>
      </DialogContent>
    </Dialog>
  );
}
