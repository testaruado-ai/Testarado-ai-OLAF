"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

type P = { x: number; y: number };

const blanco = (c: HTMLCanvasElement) => {
  const g = c.getContext("2d");
  if (!g) return;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
};

// En pixeles del lienzo: si la pantalla gira, el trazo sigue cayendo bajo el dedo.
const punto = (e: React.PointerEvent<HTMLCanvasElement>): P => {
  const c = e.currentTarget;
  const r = c.getBoundingClientRect();
  return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height };
};

/** Recuadro para firmar con el dedo, como en la INE. Avisa el PNG al terminar cada trazo, y null al borrar. */
export function FirmaDedo({ onChange }: { onChange: (png: Blob | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const last = useRef<P | null>(null);
  const caja = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null); // lo que abarca el trazo

  const avisar = useRef(onChange);
  useEffect(() => {
    avisar.current = onChange;
  });

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    let ancho = 0;
    // Nitido en pantallas retina; tope 2x para que el PNG quede muy debajo de los 300 KB del bucket.
    // Si cambia el ancho (girar el celular) se limpia: si no, la firma guardada saldria estirada.
    const preparar = () => {
      if (c.clientWidth === ancho) return;
      const habia = ancho > 0;
      ancho = c.clientWidth;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = Math.round(c.clientWidth * dpr);
      c.height = Math.round(c.clientHeight * dpr);
      blanco(c);
      last.current = null;
      caja.current = null;
      if (habia) avisar.current(null);
    };
    preparar();
    window.addEventListener("resize", preparar);
    return () => window.removeEventListener("resize", preparar);
  }, []);

  function linea(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget;
    const g = c.getContext("2d");
    const a = last.current;
    if (!e.isPrimary || !g || !a) return;
    const b = punto(e);
    g.strokeStyle = "#1F1D18";
    g.lineWidth = (2.5 * c.width) / c.getBoundingClientRect().width;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
    last.current = b;
    const k = caja.current ?? { x0: b.x, y0: b.y, x1: b.x, y1: b.y };
    caja.current = { x0: Math.min(k.x0, a.x, b.x), y0: Math.min(k.y0, a.y, b.y), x1: Math.max(k.x1, a.x, b.x), y1: Math.max(k.y1, a.y, b.y) };
  }

  // El PNG va recortado al trazo (más un margen): en el recibo la firma llena su espacio en vez de quedar chiquita.
  function fin(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget;
    const k = caja.current;
    if (!e.isPrimary || !last.current || !k) return;
    last.current = null;
    // Un toque o un rayita no es firma: no se manda hasta que el trazo abarque algo.
    if (Math.max(k.x1 - k.x0, k.y1 - k.y0) < c.width / 8) return;
    const pad = c.width / 30;
    const x = Math.max(0, Math.floor(k.x0 - pad));
    const y = Math.max(0, Math.floor(k.y0 - pad));
    const out = document.createElement("canvas");
    out.width = Math.min(c.width, Math.ceil(k.x1 + pad)) - x;
    out.height = Math.min(c.height, Math.ceil(k.y1 + pad)) - y;
    out.getContext("2d")?.drawImage(c, x, y, out.width, out.height, 0, 0, out.width, out.height);
    out.toBlob(onChange, "image/png");
  }

  return (
    <div className="grid gap-1.5 text-sm">
      <span id="firma-dedo" className="text-muted-foreground">Dibuja tu firma con el dedo</span>
      <canvas
        ref={ref}
        role="img"
        aria-labelledby="firma-dedo"
        className="h-40 w-full touch-none rounded-lg border border-border bg-white"
        onPointerDown={(e) => {
          if (!e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          last.current = punto(e);
          linea(e); // un toque deja un punto
        }}
        onPointerMove={linea}
        onPointerUp={fin}
        onPointerCancel={fin}
      />
      <Button
        type="button"
        variant="outline"
        className="min-h-11 justify-self-end"
        onClick={() => {
          if (ref.current) blanco(ref.current);
          caja.current = null;
          onChange(null);
        }}
      >
        Borrar
      </Button>
    </div>
  );
}
