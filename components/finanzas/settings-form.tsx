"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MapPin, QrCode } from "lucide-react";
import { leerUbicacion } from "@/components/asistencia/ubicacion";
import { type AsistenciaCfg, coordsDeEnlace, mapaDelRango, validarAsistencia } from "@/lib/reglas/asistencia";
import { soltarAvisos } from "@/lib/push";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

const STEPS = ["1", "5", "10"];
type Settings = Record<string, unknown>;

/** Se lee lo vigente y se mezcla: nunca se pierden otras llaves (timezone, demo, la otra tarjeta...). */
async function guardarAjustes(restaurantId: string, cambio: (actual: Settings) => Settings) {
  const supabase = createClient();
  const { data: cur, error: e1 } = await supabase.from("restaurants").select("settings").eq("id", restaurantId).single();
  if (e1 || !cur) throw e1 ?? new Error("sin ajustes");
  const { error } = await supabase
    .from("restaurants")
    .update({ settings: cambio(cur.settings as Settings) as Json })
    .eq("id", restaurantId);
  if (error) throw error;
}

/** Tarjeta "Propina y vinos". */
export function PropinaForm({ restaurantId, tipPct, wineStep }: { restaurantId: string; tipPct: number; wineStep: number }) {
  const [tip, setTip] = useState(String(Math.round(tipPct * 10000) / 100));
  const [step, setStep] = useState(String(wineStep));
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(tip);
    if (tip.trim() === "" || !Number.isFinite(n) || n < 0 || n > 30) {
      toast.error("La propina debe estar entre 0 y 30 %.");
      return;
    }
    setBusy(true);
    try {
      await guardarAjustes(restaurantId, (s) => ({ ...s, tip_pct: Math.round(n * 100) / 10000, wine_rounding_step: Number(step) }));
      toast.success("Propina y vinos guardados");
    } catch {
      toast.error("No se pudieron guardar los ajustes. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={save} className="surface grid gap-4 p-4">
      <h2 className="font-display text-xl">Propina y vinos</h2>
      <label className="grid gap-1.5 text-sm font-medium">
        Propina (%)
        <Input className="h-11" type="number" inputMode="decimal" min={0} max={30} step="0.5" value={tip} onChange={(e) => setTip(e.target.value)} />
      </label>
      <div className="grid gap-1.5 text-sm font-medium">
        <span id="redondeo">Redondeo de precio de vino</span>
        <Select value={step} onValueChange={(v) => setStep(String(v))}>
          <SelectTrigger className="h-11 w-full" aria-labelledby="redondeo">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STEPS.map((s) => (
              <SelectItem key={s} value={s}>{`A múltiplos de $${s}`}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button type="submit" className="min-h-11" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</Button>
    </form>
  );
}

/** Tarjeta "Asistencia": ubicación del restaurante, rango, turnos, tolerancia y hora de cierre. */
export function AsistenciaForm({ restaurantId, slug, asistencia, className }: { restaurantId: string; slug: string; asistencia: AsistenciaCfg; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [lat, setLat] = useState(asistencia.lat);
  const [lng, setLng] = useState(asistencia.lng);
  const [precision, setPrecision] = useState<number | null>(null);
  const [guardada, setGuardada] = useState(true);
  const [locBusy, setLocBusy] = useState(false);
  const [radio, setRadio] = useState(String(asistencia.radio_m));
  const [completo, setCompleto] = useState(String(asistencia.completo_h));
  const [medio, setMedio] = useState(String(asistencia.medio_h));
  const [tolerancia, setTolerancia] = useState(String(asistencia.tolerancia_min));
  const [cierre, setCierre] = useState(asistencia.cierre);
  const [enlace, setEnlace] = useState("");
  const [avisoEnlace, setAvisoEnlace] = useState("");

  function usarEnlace(v: string) {
    setEnlace(v);
    if (!v.trim()) return setAvisoEnlace("");
    const c = coordsDeEnlace(v);
    if (!c) {
      setAvisoEnlace(/goo\.gl/.test(v) ? "Es un enlace corto: ábrelo y copia la dirección completa de la barra." : "No encontré la ubicación en ese enlace.");
      return;
    }
    setLat(c.lat);
    setLng(c.lng);
    setPrecision(null);
    setGuardada(false);
    setAvisoEnlace(c.exacto ? "Ubicación tomada del enlace. Revisa el mapa y toca Guardar." : "Es el centro del mapa, no el pin: revisa que el círculo quede sobre el restaurante.");
  }

  async function usarUbicacion() {
    setLocBusy(true);
    const u = await leerUbicacion();
    setLocBusy(false);
    if (u === "negado") return void toast.error("No hay permiso de ubicación. Actívalo en el navegador e intenta de nuevo.");
    if (u === "sin_gps") return void toast.error("No se pudo obtener la ubicación. Intenta de nuevo en un lugar con mejor señal.");
    setLat(u.lat);
    setLng(u.lng);
    setPrecision(Math.round(u.accuracy));
    setGuardada(false);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const a = { radio_m: Number(radio), completo_h: Number(completo), medio_h: Number(medio), tolerancia_min: Number(tolerancia), cierre };
    const err = [radio, completo, medio, tolerancia, cierre].some((v) => v.trim() === "") ? "Completa todos los campos de asistencia." : validarAsistencia(a);
    if (err) {
      toast.error(err);
      return;
    }
    setBusy(true);
    try {
      await guardarAjustes(restaurantId, (s) => ({ ...s, asistencia: { ...(s as { asistencia?: object }).asistencia, ...a, lat, lng } }));
      setGuardada(true);
      toast.success("Asistencia guardada");
    } catch {
      toast.error("No se pudieron guardar los ajustes. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={save} className={cn("surface grid gap-4 p-4", className)}>
      <h2 className="font-display text-xl">Asistencia</h2>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid content-start gap-1.5 text-sm">
          <span className="font-medium">Ubicación del restaurante</span>
          <Button type="button" variant="outline" className="min-h-11" disabled={locBusy} onClick={usarUbicacion}>
            <MapPin strokeWidth={1.75} />
            {locBusy ? "Buscando ubicación…" : "Usar mi ubicación actual"}
          </Button>
          <p className="text-xs text-muted-foreground">
            {lat == null || lng == null
              ? "Sin ubicación: marcar saldrá como «Sin GPS»"
              : guardada
                ? "Ubicación guardada"
                : `Ubicación lista${precision == null ? "" : ` (±${precision} m)`}. Toca Guardar.`}
          </p>
        </div>
        <label className="grid content-start gap-1.5 text-sm font-medium">
          O pega el enlace de Google Maps
          <Input className="h-11" placeholder="Enlace del restaurante en Google Maps" value={enlace} onChange={(e) => usarEnlace(e.target.value)} />
          <span className="text-xs font-normal text-muted-foreground">
            {avisoEnlace || "Abre el restaurante en Google Maps y copia la dirección de la barra del navegador."}
          </span>
        </label>
        <label className="grid content-start gap-1.5 text-sm font-medium">
          Rango del negocio (m)
          <Input className="h-11" type="number" inputMode="numeric" min={20} max={1000} step="1" value={radio} onChange={(e) => setRadio(e.target.value)} />
        </label>
        <label className="grid content-start gap-1.5 text-sm font-medium">
          Tolerancia de llegada (min)
          <Input className="h-11" type="number" inputMode="numeric" min={0} max={120} step="1" value={tolerancia} onChange={(e) => setTolerancia(e.target.value)} />
        </label>
        <label className="grid content-start gap-1.5 text-sm font-medium">
          Turno completo (horas)
          <Input className="h-11" type="number" inputMode="decimal" min={1} max={16} step="0.5" value={completo} onChange={(e) => setCompleto(e.target.value)} />
        </label>
        <label className="grid content-start gap-1.5 text-sm font-medium">
          Medio turno (horas)
          <Input className="h-11" type="number" inputMode="decimal" min={0.5} step="0.5" value={medio} onChange={(e) => setMedio(e.target.value)} />
        </label>
        <label className="grid content-start gap-1.5 text-sm font-medium">
          Hora de cierre (para turnos de cierre)
          <Input className="h-11" type="time" value={cierre} onChange={(e) => setCierre(e.target.value)} />
        </label>
        <div className="grid content-start gap-1.5 text-sm">
          <span className="font-medium">Pantalla para la entrada</span>
          {/* <a> y no <Link>: Link carga la ruta por adelantado y bloquearía este aparato sin tocar el botón. */}
          <a
            href={`/pantalla-qr/${slug}/abrir`}
            className={buttonVariants({ className: "min-h-11" })}
            onClick={(e) => {
              // Antes de cerrar aquí la sesión: que los avisos del dueño no salgan en la pantalla de la entrada.
              e.preventDefault();
              const destino = e.currentTarget.href;
              void soltarAvisos().then(() => location.assign(destino));
            }}
          >
            <QrCode strokeWidth={1.75} aria-hidden />
            Mostrar QR de asistencia
          </a>
          <span className="text-xs text-muted-foreground">
            Este aparato se queda en el QR y aquí se cierra tu sesión. Para salir: tu usuario y contraseña.
          </span>
        </div>
      </div>
      <MapaRango lat={lat} lng={lng} radio={Number(radio)} />
      </div>
      <Button type="submit" className="min-h-11 sm:w-48 sm:justify-self-end" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</Button>
    </form>
  );
}

/** Mapa con el pin del restaurante y el círculo del rango encima (el mapa se centra en el pin). */
function MapaRango({ lat, lng, radio }: { lat: number | null; lng: number | null; radio: number }) {
  if (lat == null || lng == null)
    return (
      <div className="grid min-h-56 place-items-center rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
        Sin ubicación todavía
      </div>
    );
  const r = Number.isFinite(radio) && radio > 0 ? radio : 100;
  const { zoom, radioPx } = mapaDelRango(lat, r);
  return (
    <figure className="relative min-h-56 overflow-hidden rounded-xl border border-border">
      <iframe
        title="Ubicación del restaurante"
        src={`https://maps.google.com/maps?q=${lat},${lng}&z=${zoom}&output=embed`}
        className="absolute inset-0 size-full"
        loading="lazy"
        referrerPolicy="no-referrer"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-primary/15"
        style={{ width: radioPx * 2, height: radioPx * 2 }}
      />
      <figcaption className="absolute right-2 bottom-2 rounded-md bg-white/90 px-2 py-1 text-xs font-medium">Rango: {r} m</figcaption>
    </figure>
  );
}
