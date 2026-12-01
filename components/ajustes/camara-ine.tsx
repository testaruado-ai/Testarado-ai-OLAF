"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { medidas } from "@/components/tareas/foto";
import { recorte } from "./marco";

// En producción la INE se toma al momento con la cámara (pedido de Alex); elegir archivo solo existe en local, para probar.
const PRUEBAS = process.env.NODE_ENV !== "production";
const blanco = "bg-white/10 text-white hover:bg-white/20 hover:text-white";

/** Cámara con recuadro de credencial. Entrega la foto recortada al recuadro, en JPEG. Montar solo mientras está abierta: al desmontar apaga la cámara. */
export function CamaraIne({ lado, onFoto, onCerrar }: { lado: "frente" | "vuelta"; onFoto: (foto: Blob) => void; onCerrar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const marco = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [fallo, setFallo] = useState(false);
  const [intento, setIntento] = useState(0);
  const [tomada, setTomada] = useState(false);

  useEffect(() => {
    let vivo = true;
    let s: MediaStream | undefined;
    // Si el navegador no contesta (permiso trabado), a los 10 s sale el aviso con "Intentar de nuevo".
    const espera = setTimeout(() => vivo && !s && setFallo(true), 10_000);
    (async () => {
      try {
        // Sin mediaDevices (navegador viejo o sin https) esto truena y cae al aviso.
        s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (vivo) {
          setFallo(false); // por si contestó después de los 10 s
          setStream(s);
        }
        else s.getTracks().forEach((t) => t.stop()); // se cerró mientras pedía permiso
      } catch {
        if (vivo) setFallo(true);
      }
    })();
    return () => {
      vivo = false;
      clearTimeout(espera);
      s?.getTracks().forEach((t) => t.stop());
    };
  }, [intento]);

  useEffect(() => {
    const v = video.current;
    if (!v || !stream) return;
    v.srcObject = stream;
    v.play().catch(() => {}); // por si autoPlay no arranca (iOS)
  }, [stream]);

  function tomar() {
    const v = video.current, m = marco.current, c = lienzo.current;
    if (!v?.videoWidth || !m || !c) return;
    const pv = v.getBoundingClientRect(), pm = m.getBoundingClientRect();
    const r = recorte({ w: v.videoWidth, h: v.videoHeight }, { w: pv.width, h: pv.height }, { x: pm.left - pv.left, y: pm.top - pv.top, w: pm.width, h: pm.height });
    const { w, h } = medidas(r.w, r.h);
    c.width = w;
    c.height = h;
    c.getContext("2d")?.drawImage(v, r.x, r.y, r.w, r.h, 0, 0, w, h);
    setTomada(true);
  }

  function usar() {
    lienzo.current?.toBlob((b) => (b ? onFoto(b) : toast.error("No se pudo tomar la foto. Intenta de nuevo.")), "image/jpeg", 0.9);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onCerrar()}>
      <DialogContent
        showCloseButton={false}
        className="flex h-dvh w-full max-w-none flex-col gap-0 rounded-none bg-black p-0 text-white ring-0 sm:h-[85dvh] sm:max-w-2xl sm:rounded-xl"
      >
        <div className="flex items-center justify-between gap-2 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-2">
          <DialogTitle className="text-lg">INE de {lado}</DialogTitle>
          <DialogClose render={<Button variant="ghost" className={`min-h-11 px-3 text-base ${blanco}`} />}>Cerrar</DialogClose>
        </div>
        <div className="relative min-h-0 flex-1 overflow-hidden [container-type:size]">
          <video ref={video} autoPlay playsInline muted className="absolute inset-0 size-full object-cover" />
          {stream ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-4 text-center">
              <DialogDescription className="relative text-base text-white">
                Acomoda la INE de {lado} dentro del recuadro
                <span className="block text-sm text-white/80">Que se vea completa y sin reflejos</span>
              </DialogDescription>
              {/* La sombra enorme oscurece todo lo que queda fuera del recuadro. */}
              <div ref={marco} className="aspect-[1.586] w-[min(90cqw,calc(65cqh*1.586))] rounded-xl border-2 border-white shadow-[0_0_0_100vmax_rgb(0_0_0/0.55)]" />
            </div>
          ) : (
            <p role={fallo ? "alert" : "status"} className="absolute inset-0 grid place-items-center p-6 text-center text-base">
              {fallo
                ? "No se pudo abrir la cámara. Da permiso de cámara a OLAF en tu navegador o en Ajustes del celular y vuelve a intentar."
                : "Abriendo la cámara…"}
            </p>
          )}
          <div className={tomada ? "absolute inset-0 flex items-center justify-center bg-black p-4" : "hidden"}>
            <canvas ref={lienzo} role="img" aria-label={`Foto de la INE de ${lado}`} className="max-h-full max-w-full rounded-xl" />
          </div>
        </div>
        <div className="grid gap-2 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),1rem)]">
          {tomada ? (
            <>
              <Button className="min-h-12 text-base" onClick={usar}>Usar foto</Button>
              <Button variant="ghost" className={`min-h-12 text-base ${blanco}`} onClick={() => setTomada(false)}>Repetir</Button>
            </>
          ) : fallo ? (
            <Button className="min-h-12 text-base" onClick={() => { setFallo(false); setIntento((i) => i + 1); }}>
              <RefreshCw strokeWidth={1.75} aria-hidden />
              Intentar de nuevo
            </Button>
          ) : (
            <Button className="min-h-12 text-base" disabled={!stream} onClick={tomar}>
              <Camera strokeWidth={1.75} aria-hidden />
              Tomar foto
            </Button>
          )}
          {PRUEBAS && !tomada && (
            <>
              <input
                ref={archivo}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) onFoto(f);
                }}
              />
              <Button variant="ghost" className={`min-h-11 text-base ${blanco}`} onClick={() => archivo.current?.click()}>Elegir foto</Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
