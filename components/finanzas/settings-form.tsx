"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MapPin } from "lucide-react";
import { leerUbicacion } from "@/components/asistencia/ubicacion";
import { type AsistenciaCfg, validarAsistencia } from "@/lib/reglas/asistencia";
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
export function AsistenciaForm({ restaurantId, asistencia, className }: { restaurantId: string; asistencia: AsistenciaCfg; className?: string }) {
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
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
          Rango del negocio (m)
          <Input className="h-11" type="number" inputMode="numeric" min={30} max={1000} step="1" value={radio} onChange={(e) => setRadio(e.target.value)} />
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
      </div>
      <Button type="submit" className="min-h-11 sm:w-48 sm:justify-self-end" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</Button>
    </form>
  );
}
