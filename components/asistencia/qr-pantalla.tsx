"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { createClient } from "@/lib/supabase/client";

const hhmm = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date(iso));

export function QrPantalla({ slug, restaurantId, timezone }: { slug: string; restaurantId: string; timezone: string }) {
  const [img, setImg] = useState<string | null>(null);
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
      <Link href={`/${slug}/inicio`} className="absolute top-2 right-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-sm text-neutral-500 hover:text-neutral-900">
        Salir
      </Link>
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
      <p className="text-xs text-neutral-600">Usa en esta pantalla una cuenta de jefe, no la del dueño.</p>
    </main>
  );
}
