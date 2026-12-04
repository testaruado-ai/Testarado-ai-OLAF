"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BotonPantallaQr } from "@/components/asistencia/boton-pantalla-qr";
import { Trash2 } from "lucide-react";
import { type AsistenciaCfg, validarAsistencia } from "@/lib/reglas/asistencia";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";
import { rfcValido } from "./recibo";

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

/** Tarjeta "Nómina, propina y vinos". */
export function PropinaForm({
  restaurantId,
  tipPct,
  cardFeePct,
  wineStep,
  faltaDescanso,
  openDays,
}: {
  restaurantId: string;
  tipPct: number;
  /** Comisión de la terminal, en fracción (0.0249 = 2.49 %). */
  cardFeePct: number;
  wineStep: number;
  faltaDescanso: boolean;
  openDays: number;
}) {
  const [tip, setTip] = useState(String(Math.round(tipPct * 10000) / 100));
  const [fee, setFee] = useState(String(Math.round(cardFeePct * 10000) / 100));
  const [falta, setFalta] = useState(faltaDescanso);
  const [step, setStep] = useState(String(wineStep));
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(tip);
    if (tip.trim() === "" || !Number.isFinite(n) || n < 0 || n > 30) {
      toast.error("La propina debe estar entre 0 y 30 %.");
      return;
    }
    const f = Number(fee);
    if (fee.trim() === "" || !Number.isFinite(f) || f < 0 || f > 10) {
      toast.error("La comisión de la terminal debe estar entre 0 y 10 %.");
      return;
    }
    setBusy(true);
    try {
      await guardarAjustes(restaurantId, (s) => ({ ...s, tip_pct: Math.round(n * 100) / 10000, card_fee_pct: Math.round(f * 100) / 10000, wine_rounding_step: Number(step), falta_descanso: falta }));
      toast.success("Ajustes guardados");
    } catch {
      toast.error("No se pudieron guardar los ajustes. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={save} className="surface grid gap-4 p-4">
      <h2 className="font-display text-xl">Nómina, propina y vinos</h2>
      <div className="grid gap-1">
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="size-5 accent-primary" checked={falta} onChange={(e) => setFalta(e.target.checked)} />
          Una falta también quita parte del descanso pagado
        </label>
        <p className="text-xs text-muted-foreground">
          {`Si la activas: con ${openDays} días abiertos: una falta quita 1 y 1/${openDays}, y un medio turno, ½ y 1/${openDays * 2}.`}
        </p>
      </div>
      <label className="grid gap-1.5 text-sm font-medium">
        Propina (%)
        <Input className="h-11" type="number" inputMode="decimal" min={0} max={30} step="0.5" value={tip} onChange={(e) => setTip(e.target.value)} />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        Comisión de la terminal (%)
        <Input className="h-11" type="number" inputMode="decimal" min={0} max={10} step="0.01" value={fee} onChange={(e) => setFee(e.target.value)} />
        <span className="text-xs font-normal text-muted-foreground">La bolsa de propina sale así: al ingreso de la semana (venta y propinas) se le quita esta comisión y de lo que queda se toma el porcentaje de propina.</span>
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

/** Tarjeta "Datos fiscales": razón social y RFC de la constancia. Opcionales; si están, salen en los recibos de nómina. */
export function FiscalForm({ restaurantId, razonSocial, rfc }: { restaurantId: string; razonSocial?: string; rfc?: string }) {
  const [razon, setRazon] = useState(razonSocial ?? "");
  const [clave, setClave] = useState(rfc ?? "");
  const [busy, setBusy] = useState(false);
  const [mal, setMal] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const r = clave.trim();
    if (r && !rfcValido(r)) return setMal(true);
    setMal(false);
    setBusy(true);
    try {
      // undefined: al guardar como JSON la llave se quita, así borrar el campo lo saca del recibo.
      await guardarAjustes(restaurantId, (s) => ({ ...s, razon_social: razon.trim().replace(/\s+/g, " ") || undefined, rfc: r || undefined }));
      toast.success("Datos fiscales guardados");
    } catch {
      toast.error("No se pudieron guardar los ajustes. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={save} className="surface grid gap-4 p-4">
      <h2 className="font-display text-xl">Datos fiscales</h2>
      <p className="text-xs text-muted-foreground">Opcionales. Cópialos de tu constancia de situación fiscal: salen en los recibos de nómina.</p>
      <label className="grid gap-1.5 text-sm font-medium">
        Razón social
        <Input className="h-11" maxLength={150} value={razon} onChange={(e) => setRazon(e.target.value)} />
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        RFC
        <Input
          className="h-11 uppercase"
          maxLength={13}
          autoCapitalize="characters"
          autoComplete="off"
          value={clave}
          onChange={(e) => {
            setClave(e.target.value.toUpperCase());
            setMal(false);
          }}
          aria-invalid={mal || undefined}
          aria-describedby={mal ? "rfc-err" : undefined}
        />
        {mal && (
          <span id="rfc-err" role="alert" className="font-normal text-destructive">
            Revisa el RFC: son 12 o 13 letras y números, como en tu constancia.
          </span>
        )}
      </label>
      <Button type="submit" className="min-h-11" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</Button>
    </form>
  );
}

const DIAS_SEMANA = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

/** Tarjeta "Asistencia": turnos, tolerancia y hora de cierre por día. */
export function AsistenciaForm({ restaurantId, slug, asistencia, closedWeekdays, className }: { restaurantId: string; slug: string; asistencia: AsistenciaCfg; closedWeekdays: number[]; className?: string }) {
  const abiertos = ["1", "2", "3", "4", "5", "6", "7"].filter((k) => !closedWeekdays.includes(Number(k))) as (keyof NonNullable<AsistenciaCfg["cierres"]>)[];
  const [busy, setBusy] = useState(false);
  const [completo, setCompleto] = useState(String(asistencia.completo_h));
  const [medio, setMedio] = useState(String(asistencia.medio_h));
  const [tolerancia, setTolerancia] = useState(String(asistencia.tolerancia_min));
  const [cierres, setCierres] = useState<Record<string, string>>(Object.fromEntries(abiertos.map((k) => [k, asistencia.cierres?.[k] ?? asistencia.cierre])));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const a = { completo_h: Number(completo), medio_h: Number(medio), tolerancia_min: Number(tolerancia), cierres };
    const err = [completo, medio, tolerancia, ...Object.values(cierres)].some((v) => v.trim() === "") ? "Completa todos los campos de asistencia." : validarAsistencia({ ...a, cierre: asistencia.cierre });
    if (err) {
      toast.error(err);
      return;
    }
    setBusy(true);
    try {
      await guardarAjustes(restaurantId, (s) => ({ ...s, asistencia: { ...(s as { asistencia?: object }).asistencia, ...a } }));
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
        <div className="grid content-start gap-1.5 text-sm">
          <span className="font-medium">Pantalla para la entrada</span>
          <BotonPantallaQr slug={slug}>Mostrar QR de asistencia</BotonPantallaQr>
          <span className="text-xs text-muted-foreground">
            Este aparato se queda en el QR y aquí se cierra tu sesión. Para salir: tu usuario y PIN.
          </span>
          <span className="text-xs text-muted-foreground">
            El QR cambia cada 2 minutos: una foto no sirve para marcar después.
          </span>
        </div>
      </div>
      <div className="grid gap-1.5">
        <h3 className="text-sm font-medium">Hora de cierre por día</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {abiertos.map((k) => (
            <label key={k} className="grid content-start gap-1.5 text-sm font-medium">
              {DIAS_SEMANA[Number(k) - 1]}
              <Input className="h-11" type="time" value={cierres[k]} onChange={(e) => setCierres((c) => ({ ...c, [k]: e.target.value }))} />
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Si cierras a medianoche, pon 12:00 a. m. (00:00). El resumen te llega 30 minutos después del cierre.</p>
      </div>
      <Button type="submit" className="min-h-11 sm:w-48 sm:justify-self-end" disabled={busy}>{busy ? "Guardando…" : "Guardar"}</Button>
    </form>
  );
}

/** Tarjeta "Gastos": categorías de Caja. Quitar una no cambia los gastos ya anotados. */
export function GastosForm({ restaurantId, categorias }: { restaurantId: string; categorias: string[] }) {
  const [lista, setLista] = useState(categorias);
  const [nueva, setNueva] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function agregar(e: React.FormEvent) {
    e.preventDefault();
    const n = nueva.trim();
    if (!n || n.length > 40) return setError("Escribe un nombre de 1 a 40 caracteres.");
    if (lista.some((c) => c.toLowerCase() === n.toLowerCase())) return setError("Esa categoría ya existe.");
    setError("");
    setLista([...lista, n]);
    setNueva("");
  }

  async function save() {
    if (lista.length === 0) return toast.error("Deja al menos una categoría.");
    setBusy(true);
    try {
      await guardarAjustes(restaurantId, (s) => ({ ...s, gastos_categorias: lista }));
      toast.success("Categorías guardadas");
    } catch {
      toast.error("No se pudieron guardar los ajustes. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface grid gap-4 p-4" aria-labelledby="gastos-cat">
      <h2 id="gastos-cat" className="font-display text-xl">Gastos</h2>
      <p className="text-xs text-muted-foreground">Categorías para anotar gastos en Caja. Quitar una no cambia los gastos ya anotados.</p>
      <ul className="grid gap-1">
        {lista.map((c) => (
          <li key={c} className="flex min-h-11 items-center justify-between gap-2 text-sm">
            <span className="[overflow-wrap:anywhere]">{c}</span>
            <Button type="button" variant="destructive" size="icon" className="size-11 shrink-0" onClick={() => setLista(lista.filter((x) => x !== c))} aria-label={`Quitar categoría ${c}`}>
              <Trash2 strokeWidth={1.75} aria-hidden />
            </Button>
          </li>
        ))}
      </ul>
      <form noValidate onSubmit={agregar} className="grid gap-1.5">
        <label htmlFor="cat-nueva" className="text-sm font-medium">Nueva categoría</label>
        <div className="flex gap-2">
          <Input id="cat-nueva" className="h-11" maxLength={40} value={nueva} onChange={(e) => setNueva(e.target.value)} aria-invalid={!!error} aria-describedby={error ? "cat-err" : undefined} />
          <Button type="submit" variant="outline" className="min-h-11">Agregar</Button>
        </div>
        {error && <p id="cat-err" className="text-sm text-destructive">{error}</p>}
      </form>
      <Button type="button" className="min-h-11" onClick={save} disabled={busy}>{busy ? "Guardando…" : "Guardar"}</Button>
    </section>
  );
}
