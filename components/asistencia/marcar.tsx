"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, LockKeyhole, QrCode } from "lucide-react";
import { toast } from "sonner";
import type { Estado } from "@/components/finanzas/recibo";
import { Dot, LEYENDA } from "@/components/finanzas/recibo-vista";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { avisoTexto, diaLaboral, horasSalidaTemprana } from "@/lib/reglas/asistencia";
import { paseVigente } from "@/lib/qr";
import { createClient } from "@/lib/supabase/client";
import { leerUbicacion } from "./ubicacion";

type Resultado = "dentro" | "lejos" | "sin_gps" | "qr";
export type MiAsistencia = {
  hoy: string;
  turno: { starts_at: string; ends_at: string | null } | null;
  marcas: { day: string; kind: "entrada" | "salida"; at: string; result: Resultado; method: "gps" | "qr"; distance_m: number | null }[];
  semana: { day: string; points: number | null; turno: boolean }[];
};

const SIN_RED = "Sin conexión. Avísale a tu jefe.";
const wd = new Intl.DateTimeFormat("es-MX", { weekday: "short", timeZone: "UTC" });
const hhmm = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date(iso));
const hora = (t: string) => t.slice(0, 5);
const resultado = (r: Resultado, distancia?: number | null) =>
  r === "dentro" ? "En el restaurante" : r === "qr" ? "con QR" : r === "lejos" ? avisoTexto("lejos", distancia) : avisoTexto("sin_gps");

/** null = dia futuro con turno: todavia no se sabe. */
function estadoDia(d: MiAsistencia["semana"][number], hoy: string): Estado | null {
  if ((d.points ?? 0) >= 1) return "completo";
  if ((d.points ?? 0) > 0) return "medio";
  if (!d.turno) return "descanso";
  return d.day < hoy ? "falta" : null;
}

export function Marcar({ slug, restaurantId, data, pase, mostrarQr, brandColor, timezone, medioH }: {
  slug: string;
  restaurantId: string;
  data: MiAsistencia;
  pase: string | null;
  /** Jefe: atajo a la pantalla del QR. */
  mostrarQr: boolean;
  brandColor: string;
  timezone: string;
  /** Horas de medio turno: una salida antes de eso cuenta 0. */
  medioH: number;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [negado, setNegado] = useState(false);
  const busy = useRef(false);
  const entrada = data.marcas.find((m) => m.day === data.hoy && m.kind === "entrada");
  const salida = data.marcas.findLast((m) => m.day === data.hoy && m.kind === "salida");
  const kind = entrada ? "salida" : "entrada";
  const auto = useRef(false);
  const [confirmar, setConfirmar] = useState<number | null>(null);
  // Si el celular estuvo dormido de un día para otro, los datos son de ayer: se vuelven a leer antes de dejar marcar.
  const [hoyReal, setHoyReal] = useState(data.hoy);
  const viejo = hoyReal !== data.hoy;

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      setHoyReal(diaLaboral(Date.now(), timezone));
      router.refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router, timezone]);

  function pedirMarca() {
    const h = entrada ? horasSalidaTemprana(entrada.at, Date.now(), medioH) : null;
    if (h === null) void marcar();
    else setConfirmar(h);
  }

  async function marcar() {
    if (busy.current) return;
    setNegado(false);
    if (!navigator.onLine) return void toast.error(SIN_RED);
    busy.current = true;
    setSaving(true);
    try {
      let coords: { p_lat: number; p_lng: number; p_accuracy: number } | undefined;
      // El pase se revisa al tocar: si ya venció (o es de otro restaurante) se usa la ubicacion de siempre.
      const conPase = paseVigente(pase, restaurantId);
      if (!conPase) {
        const u = await leerUbicacion();
        if (u === "negado") return void setNegado(true);
        if (u !== "sin_gps") coords = { p_lat: u.lat, p_lng: u.lng, p_accuracy: u.accuracy };
      }
      const { data: rows, error } = await createClient().rpc("marcar_asistencia", {
        p_restaurant: restaurantId,
        p_kind: kind,
        ...coords,
        ...(conPase && pase ? { p_pase: pase } : {}),
      });
      // Un fallo de red llega como error sin codigo de PostgREST; los errores reales de la RPC traen codigo.
      if (error) return void toast.error(!error.code ? SIN_RED : error.message);
      const nombre = kind === "entrada" ? "Entrada" : "Salida";
      const fila = rows?.[0];
      toast.success(fila ? `${nombre} registrada ${hhmm(fila.at, timezone)} · ${resultado(fila.result as Resultado, fila.distance_m)}` : `${nombre} registrada`);
      router.refresh();
    } catch {
      toast.error(SIN_RED);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  // Con pase y sin entrada hoy, la entrada se marca sola, una vez (el ref aguanta el doble efecto de dev).
  useEffect(() => {
    if (!paseVigente(pase, restaurantId) || entrada || salida || auto.current) return;
    auto.current = true;
    void marcar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const turno = data.turno
    ? `Tu turno de hoy: ${hora(data.turno.starts_at)} – ${data.turno.ends_at ? hora(data.turno.ends_at) : "cierre"}`
    : "Hoy no tienes turno";

  return (
    <div className="grid max-w-md gap-4">
      <section className="surface grid gap-4 p-4">
        <p className="text-sm text-muted-foreground">{turno}</p>
        {entrada && (
          <p className="font-semibold">
            {entrada.result === "qr" ? "Entrada registrada" : "Entraste a las"} {hhmm(entrada.at, timezone)} · {resultado(entrada.result, entrada.distance_m)}
          </p>
        )}
        {salida ? (
          <p className="font-semibold">Saliste a las {hhmm(salida.at, timezone)} · {resultado(salida.result, salida.distance_m)}</p>
        ) : (
          <Button size="lg" className="min-h-14 w-full text-base" onClick={pedirMarca} disabled={saving || viejo} aria-busy={saving}>
            {saving && <Loader2 className="animate-spin" strokeWidth={1.75} />}
            {kind === "entrada" ? "Marcar entrada" : "Marcar salida"}
          </Button>
        )}
        {viejo && <p className="text-sm text-muted-foreground">Actualizando tu pantalla…</p>}
        {negado && (
          <div role="alert" className="grid gap-2 rounded-lg border border-border p-3 text-sm">
            <p className="flex items-start gap-2 font-semibold">
              <LockKeyhole className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
              Para marcar, activa tu ubicación o escanea el QR de la entrada
            </p>
            <p><span className="font-medium">iPhone:</span> Ajustes › Privacidad › Localización › Safari o la app, elige &quot;Al usar la app&quot; y enciende &quot;Ubicación precisa&quot;.</p>
            <p><span className="font-medium">Android:</span> toca el candado de la barra de direcciones › Permisos › Ubicación.</p>
          </div>
        )}
        <p className="text-xs text-muted-foreground">La plataforma revisa tu ubicación solo al marcar. No guarda dónde estás, solo qué tan lejos del restaurante.</p>
      </section>

      {confirmar !== null && (
        <Dialog open onOpenChange={(o) => !o && setConfirmar(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>¿Marcar salida?</DialogTitle>
              <DialogDescription>
                Llevas {Math.round(confirmar * 10) / 10} h desde tu entrada. Si marcas tu salida ahora, ese día cuenta como 0. ¿Marcar salida?
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Button className="min-h-11" onClick={() => { setConfirmar(null); void marcar(); }}>Sí, marcar salida</Button>
              <Button variant="outline" className="min-h-11" onClick={() => setConfirmar(null)}>Cancelar</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {mostrarQr && (
        <Link href={`/pantalla-qr/${slug}`} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
          <QrCode strokeWidth={1.75} aria-hidden />
          Mostrar QR de asistencia
        </Link>
      )}

      <section className="surface grid gap-3 p-4" aria-label="Esta semana">
        <h2 className="font-semibold">Esta semana</h2>
        <ul className="grid grid-cols-7 gap-1 text-center text-xs">
          {data.semana.map((d) => {
            const e = estadoDia(d, data.hoy);
            return (
              <li key={d.day} className="grid justify-items-center gap-1">
                <span className="text-muted-foreground">{wd.format(new Date(`${d.day}T00:00:00Z`)).replace(".", "")}</span>
                <span>{Number(d.day.slice(8))}</span>
                <span className="flex size-3.5 items-center justify-center">
                  {e ? <Dot estado={e} color={brandColor} /> : <span className="size-1 rounded-full bg-border" aria-hidden />}
                </span>
                <span className="sr-only">{e ? LEYENDA.find(([k]) => k === e)?.[1] : "Aún no"}</span>
              </li>
            );
          })}
        </ul>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {LEYENDA.map(([e, texto]) => (
            <span key={e} className="inline-flex items-center gap-1.5">
              <span className="flex size-3.5 items-center justify-center"><Dot estado={e} color={brandColor} /></span>
              {texto}
            </span>
          ))}
        </p>
      </section>
    </div>
  );
}
