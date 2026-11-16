"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { salirDePantallaQr } from "@/app/pantalla-qr/[slug]/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";

const hhmm = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date(iso));

export function QrPantalla({ slug, restaurantId, timezone }: { slug: string; restaurantId: string; timezone: string }) {
  const [img, setImg] = useState<string | null>(null);
  const [salir, setSalir] = useState(false);
  const [clave, setClave] = useState("");
  const [errorSalir, setErrorSalir] = useState("");
  const [saliendo, setSaliendo] = useState(false);

  // Si la contraseña es correcta, la acción desbloquea el aparato y lleva a Ajustes (no regresa).
  async function confirmarSalida(e: React.FormEvent) {
    e.preventDefault();
    setSaliendo(true);
    const msg = await salirDePantallaQr(slug, clave);
    setSaliendo(false);
    setClave("");
    setErrorSalir(msg);
  }
  const [vence, setVence] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let vivo = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let actual = "";
    async function cargar() {
      try {
        const { data, error } = await createClient().rpc("qr_asistencia", { p_restaurant: restaurantId });
        const fila = data?.[0];
        if (error || !fila) throw new Error("qr");
        if (fila.codigo !== actual) {
          const url = await QRCode.toDataURL(`${location.origin}/qr/${slug}/${fila.codigo}`, { margin: 1, width: 640 });
          if (!vivo) return;
          actual = fila.codigo;
          setImg(url);
        }
        if (!vivo) return;
        setVence(fila.vence);
        setError(false);
        // Vuelve a pedir justo al vencer (+1 s); cada 10 s como respaldo si el reloj se atrasa.
        const espera = Math.min(10_000, Math.max(1_000, new Date(fila.vence).getTime() - Date.now() + 1_000));
        timer = setTimeout(cargar, espera);
      } catch {
        if (!vivo) return;
        setError(true);
        timer = setTimeout(cargar, 10_000);
      }
    }
    cargar();
    return () => {
      vivo = false;
      clearTimeout(timer);
    };
  }, [slug, restaurantId]);

  return (
    <main className="fixed inset-0 z-50 grid content-center justify-items-center gap-3 bg-white p-4 text-center text-neutral-900">
      <button
        type="button"
        onClick={() => setSalir(true)}
        className="absolute top-2 right-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-sm text-neutral-500 hover:text-neutral-900"
      >
        Salir
      </button>
      <Dialog open={salir} onOpenChange={(o) => { setSalir(o); setClave(""); setErrorSalir(""); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Quitar la pantalla del QR</DialogTitle>
            <DialogDescription>Escribe la contraseña del dueño.</DialogDescription>
          </DialogHeader>
          <form onSubmit={confirmarSalida} className="grid gap-3">
            {/* new-password: que el navegador no ofrezca la contraseña guardada del dueño */}
            <Input
              type="password"
              autoComplete="new-password"
              aria-label="Contraseña del dueño"
              className="h-11 text-base"
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              autoFocus
            />
            {errorSalir && <p role="alert" className="text-sm font-medium text-destructive">{errorSalir}</p>}
            <Button type="submit" className="min-h-11" disabled={saliendo || !clave}>{saliendo ? "Revisando…" : "Quitar QR"}</Button>
          </form>
        </DialogContent>
      </Dialog>
      <div className="grid aspect-square w-[min(92vw,calc(100dvh-11rem))] place-items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {img && <img src={img} alt="Código QR para marcar asistencia" className="size-full" />}
      </div>
      <p className="text-xl font-semibold">Escanea con tu cámara para marcar</p>
      {vence && !error && <p className="text-sm text-neutral-600">Cambia a las {hhmm(vence, timezone)}</p>}
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          No se pudo cargar el código. Reintentando…
        </p>
      )}
    </main>
  );
}
