"use client";

import { QrCode } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { soltarAvisos } from "@/lib/push";

/** Botón "mostrar QR en este aparato" (dueño y jefe). <a> y no <Link>: Link carga la ruta por adelantado y bloquearía este aparato sin tocar el botón. */
export function BotonPantallaQr({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <a
      href={`/pantalla-qr/${slug}/abrir`}
      className={buttonVariants({ className: "min-h-11" })}
      onClick={(e) => {
        // Antes de cerrar aquí la sesión: que los avisos de quien abre no salgan en la pantalla de la entrada.
        e.preventDefault();
        const destino = e.currentTarget.href;
        void soltarAvisos().then(() => location.assign(destino));
      }}
    >
      <QrCode strokeWidth={1.75} aria-hidden />
      {children}
    </a>
  );
}
