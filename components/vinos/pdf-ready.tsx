"use client";

import { useState } from "react";
import { Download, Mail, MessageCircle, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { longDateEs } from "./order-doc";

/** El PDF ya esta armado: `navigator.share` debe correr dentro del toque (iOS exige activacion reciente), por eso no se arma aqui. */
export function PdfReady({ file, restaurant, supplierEmail, iso, title = "Pedido listo", whatsapp, onClose }: {
  file: File;
  /** restaurant, supplierEmail e iso solo sirven para el correo; sin ellos no hay boton de correo. */
  restaurant?: string;
  supplierEmail?: string | null;
  iso?: string;
  title?: string;
  /** Texto del mensaje: cambia "Compartir" por "Mandar por WhatsApp". */
  whatsapp?: string;
  onClose: () => void;
}) {
  const [canShare] = useState(() => typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [file] }));
  // WhatsApp: la hoja de compartir solo en celular/tablet (toque); en computadora se descarga y se abre WhatsApp Web.
  const [touch] = useState(() => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches);

  function share() {
    navigator.share({ files: [file], title: file.name }).catch((e: unknown) => {
      if ((e as Error)?.name !== "AbortError") toast.error("No se pudo compartir.");
    });
  }

  // Sin compartir archivos (computadora): se descarga el PDF y se abre WhatsApp Web para adjuntarlo.
  function sendWhatsapp() {
    if (canShare && touch) return share();
    download();
    window.open(`https://wa.me/?text=${encodeURIComponent(whatsapp!)}`, "_blank", "noopener");
    toast("Se descargó el PDF. Adjúntalo en WhatsApp.");
  }

  function download() {
    const url = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const date = iso ? longDateEs(iso) : "";
  const mail = supplierEmail && restaurant
    ? `mailto:${supplierEmail}?subject=${encodeURIComponent(`Pedido de vinos ${restaurant} – ${date}`)}&body=${encodeURIComponent(
        `Hola, les comparto el pedido de vinos de ${restaurant} del ${date}. Va adjunto en PDF.\n\nSaludos,\n${restaurant}`,
      )}`
    : null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="break-all">{file.name}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {whatsapp ? (
            <Button className="min-h-11" onClick={sendWhatsapp}>
              <MessageCircle strokeWidth={1.75} aria-hidden />
              Mandar por WhatsApp
            </Button>
          ) : (
            canShare && (
              <Button className="min-h-11" onClick={share}>
                <Share2 strokeWidth={1.75} aria-hidden />
                Compartir
              </Button>
            )
          )}
          <Button variant={canShare || whatsapp ? "outline" : "default"} className="min-h-11" onClick={download}>
            <Download strokeWidth={1.75} aria-hidden />
            Descargar
          </Button>
          {mail && (
            <a href={mail} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
              <Mail strokeWidth={1.75} aria-hidden />
              Abrir correo
            </a>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
