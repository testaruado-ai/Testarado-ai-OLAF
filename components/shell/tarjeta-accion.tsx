"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export type EstadoAccion = "pendiente" | "hecha" | "fallo" | "rechazada";

const FINAL: Record<Exclude<EstadoAccion, "pendiente">, string> = {
  hecha: "✓ Hecho",
  fallo: "✗ No se pudo. Ábrelo en la pantalla.",
  rechazada: "Cancelado",
};

/** Propuesta del asistente: Andrés confirma (Sí) o cancela (No); el cambio lo hace el servidor. */
export function TarjetaAccion({ texto, detalle, estado, mensaje, onResponder }: { texto: string; detalle?: string[]; estado: EstadoAccion; mensaje?: string; onResponder: (si: boolean) => Promise<void> }) {
  const [espera, setEspera] = useState(false);
  const [ver, setVer] = useState(false);

  async function responder(si: boolean) {
    setEspera(true);
    try {
      await onResponder(si);
    } finally {
      setEspera(false);
    }
  }

  return (
    // grid-cols-1 (minmax(0, 1fr)): sin eso una palabra larga ensancha la columna y no se parte.
    <div className="grid max-w-[85%] grid-cols-1 gap-2 self-start rounded-2xl border border-border bg-card px-3 py-2 text-sm wrap-break-word">
      <p>{texto}</p>
      {detalle?.length ? (
        <>
          <button type="button" aria-expanded={ver} onClick={() => setVer((v) => !v)} className="min-h-11 justify-self-start rounded-lg px-1 text-primary underline outline-none focus-visible:outline-2 focus-visible:outline-primary">
            Ver detalle
          </button>
          {ver && <ul className="grid list-disc gap-1 pl-4">{detalle.map((d, i) => <li key={i}>{d}</li>)}</ul>}
        </>
      ) : null}
      {estado === "pendiente" ? (
        <div className="flex gap-2">
          <Button className="min-h-11 flex-1" disabled={espera} onClick={() => responder(true)}>Sí, hazlo</Button>
          <Button variant="outline" className="min-h-11 flex-1" disabled={espera} onClick={() => responder(false)}>No</Button>
        </div>
      ) : (
        <p className="font-medium">{estado === "fallo" && mensaje ? `✗ ${mensaje}` : FINAL[estado]}</p>
      )}
    </div>
  );
}
