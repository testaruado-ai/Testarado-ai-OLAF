"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const ANCHO_MAX = 640;
const CADA_MS = 250;

/** Cámara trasera que lee un QR con jsqr. Llama onTexto una sola vez y suelta la cámara al cerrarse. */
export function Escaner({ onTexto, onCerrar }: { onTexto: (texto: string) => void; onCerrar: () => void }) {
  // El <video> vive en el portal del Dialog y puede montarse después que la cámara: stream y video van en estado y se unen en cuanto ambos existen.
  const video = useRef<HTMLVideoElement | null>(null);
  const [listo, setListo] = useState(false);
  const ponerVideo = useCallback((el: HTMLVideoElement | null) => { video.current = el; setListo(!!el); }, []);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [sinCamara, setSinCamara] = useState(false);
  // Los callbacks cambian en cada render del padre; los efectos corren sin depender de ellos.
  const cb = useRef(onTexto);
  useEffect(() => { cb.current = onTexto; });

  useEffect(() => {
    let vivo = true;
    let s: MediaStream | undefined;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("sin camara");
        s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (!vivo) return s.getTracks().forEach((t) => t.stop());
        setStream(s);
      } catch {
        if (vivo) setSinCamara(true);
      }
    })();
    return () => {
      vivo = false;
      s?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    const v = video.current;
    if (!stream || !listo || !v) return;
    let vivo = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    (async () => {
      try {
        const { default: jsQR } = await import("jsqr");
        v.srcObject = stream;
        await v.play();
        if (!vivo) return;
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        timer = setInterval(() => {
          if (!ctx || !v.videoWidth) return;
          const k = Math.min(1, ANCHO_MAX / v.videoWidth);
          canvas.width = Math.round(v.videoWidth * k);
          canvas.height = Math.round(v.videoHeight * k);
          ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
          const q = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
          if (!q?.data) return;
          clearInterval(timer);
          cb.current(q.data);
        }, CADA_MS);
      } catch {
        if (vivo) setSinCamara(true);
      }
    })();
    return () => {
      vivo = false;
      clearInterval(timer);
    };
  }, [stream, listo]);

  return (
    <Dialog open onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Escanea el QR de la entrada</DialogTitle>
          <DialogDescription className="sr-only">Apunta la cámara al QR de la entrada.</DialogDescription>
        </DialogHeader>
        {sinCamara ? (
          <div role="alert" className="grid gap-2 rounded-lg border border-border p-3 text-sm">
            <p className="flex items-start gap-2 font-semibold">
              <LockKeyhole className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
              Para marcar, permite la cámara o escanea el QR con la cámara de tu celular.
            </p>
            <p><span className="font-medium">iPhone:</span> Ajustes › Safari › Cámara, elige «Permitir».</p>
            <p><span className="font-medium">Android:</span> toca el candado de la barra de direcciones › Permisos › Cámara.</p>
          </div>
        ) : (
          <video ref={ponerVideo} playsInline muted className="aspect-square w-full rounded-lg bg-black object-cover" />
        )}
      </DialogContent>
    </Dialog>
  );
}
