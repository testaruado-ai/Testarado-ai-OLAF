"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { salirDePantallaQr } from "@/app/pantalla-qr/[slug]/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

const hhmm = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date(iso));

type Codigo = { codigo: string; vence: string; zona: string };

/** Pantalla de la entrada: sin sesión; pide el código con el permiso de pantalla (galleta que solo ve el servidor). */
export function QrPantalla({ slug }: { slug: string }) {
  const [img, setImg] = useState<string | null>(null);
  const [vence, setVence] = useState<Codigo | null>(null);
  const [error, setError] = useState<"" | "red" | "permiso">("");
  const [salir, setSalir] = useState(false);
  const [usuario, setUsuario] = useState("");
  const [clave, setClave] = useState("");
  const [errorSalir, setErrorSalir] = useState("");
  const [saliendo, setSaliendo] = useState(false);

  // Si es el dueño o un jefe, la acción cierra el permiso, lo deja adentro y lo lleva a su página (no regresa).
  async function confirmarSalida(e: React.FormEvent) {
    e.preventDefault();
    setSaliendo(true);
    const msg = await salirDePantallaQr(slug, usuario, clave);
    setSaliendo(false);
    setClave("");
    setErrorSalir(msg);
  }

  useEffect(() => {
    let vivo = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let actual = "";
    async function cargar() {
      try {
        const r = await fetch(`/pantalla-qr/${slug}/codigo`, { cache: "no-store" });
        if (r.status === 401) {
          if (vivo) setError("permiso"); // permiso cerrado: ya no sirve reintentar
          return;
        }
        const fila: Codigo = await r.json();
        if (!r.ok || !fila.codigo) throw new Error("qr");
        if (fila.codigo !== actual) {
          const url = await QRCode.toDataURL(`${location.origin}/qr/${slug}/${fila.codigo}`, { margin: 1, width: 640 });
          if (!vivo) return;
          actual = fila.codigo;
          setImg(url);
        }
        if (!vivo) return;
        setVence(fila);
        setError("");
        // Vuelve a pedir justo al vencer (+1 s); cada 10 s como respaldo si el reloj se atrasa.
        const espera = Math.min(10_000, Math.max(1_000, new Date(fila.vence).getTime() - Date.now() + 1_000));
        timer = setTimeout(cargar, espera);
      } catch {
        if (!vivo) return;
        setError("red");
        timer = setTimeout(cargar, 10_000);
      }
    }
    cargar();
    return () => {
      vivo = false;
      clearTimeout(timer);
    };
  }, [slug]);

  return (
    <main className="fixed inset-0 z-50 grid content-center justify-items-center gap-3 bg-white p-4 text-center text-neutral-900">
      <button
        type="button"
        onClick={() => setSalir(true)}
        className="absolute top-2 right-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-sm text-neutral-500 hover:text-neutral-900"
      >
        Salir
      </button>
      <Dialog open={salir} onOpenChange={(o) => { setSalir(o); setUsuario(""); setClave(""); setErrorSalir(""); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Quitar la pantalla del QR</DialogTitle>
            <DialogDescription>Solo el dueño o un jefe: escribe tu usuario y PIN. Quedarás con tu sesión abierta en este aparato.</DialogDescription>
          </DialogHeader>
          <form onSubmit={confirmarSalida} className="grid gap-3">
            {/* off / new-password: que el navegador no ofrezca usuario ni contraseña guardados */}
            <Input
              aria-label="Usuario del dueño o jefe"
              placeholder="Usuario"
              autoComplete="off"
              autoCapitalize="none"
              className="h-11 text-base"
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              autoFocus
            />
            <Input
              type="password"
              inputMode="numeric"
              maxLength={6}
              aria-label="PIN del dueño o jefe"
              placeholder="PIN"
              autoComplete="new-password"
              className="h-11 text-base"
              value={clave}
              onChange={(e) => setClave(e.target.value)}
            />
            {errorSalir && <p role="alert" className="text-sm font-medium text-destructive">{errorSalir}</p>}
            <Button type="submit" className="min-h-11" disabled={saliendo || !usuario.trim() || !clave}>
              {saliendo ? "Revisando…" : "Quitar QR"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
      {error === "permiso" ? (
        <p role="alert" className="max-w-sm text-lg font-medium">Esta pantalla ya no es válida. Pide al dueño o a un jefe que abra el QR de nuevo.</p>
      ) : (
        <>
          <div className="grid aspect-square w-[min(92vw,calc(100dvh-11rem))] place-items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {img && <img src={img} alt="Código QR para marcar asistencia" className="size-full" />}
          </div>
          <p className="text-xl font-semibold">Escanea con tu cámara para marcar</p>
          {vence && !error && <p className="text-sm text-neutral-600">Cambia a las {hhmm(vence.vence, vence.zona)}</p>}
          {error === "red" && (
            <p role="alert" className="text-sm font-medium text-destructive">
              No se pudo cargar el código. Reintentando…
            </p>
          )}
        </>
      )}
    </main>
  );
}
