"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { Estado } from "@/components/finanzas/recibo";
import { Dot, LEYENDA } from "@/components/finanzas/recibo-vista";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { avisoTexto, diaLaboral, horasSalidaTemprana } from "@/lib/reglas/asistencia";
import { codigoDeQr, paseVigente } from "@/lib/qr";
import { conLimite, ENVIAR_EVENTO, esErrorDeNegocio, guardarPendiente, leerPendientes, PENDIENTES_EVENTO, senalLimite, type Pendiente } from "@/lib/pendientes";
import { createClient } from "@/lib/supabase/client";
import { soltarPase } from "@/app/[restaurante]/asistencia/actions";
import { Escaner } from "./escaner";

type Resultado = "dentro" | "lejos" | "sin_gps" | "qr" | "sin_senal";
export type MiAsistencia = {
  hoy: string;
  turno: { starts_at: string; ends_at: string | null } | null;
  marcas: { day: string; kind: "entrada" | "salida"; at: string; result: Resultado; method: "gps" | "qr"; distance_m: number | null }[];
  semana: { day: string; points: number | null; turno: boolean }[];
};

const ahora = () => Date.now(); // fuera del render: el lint de pureza no sigue llamadas desde manejadores
const SIN_RED = "Sin conexión. Avísale a tu jefe.";
const SIN_CONEXION = "Sin conexión. Intenta de nuevo.";
const wd = new Intl.DateTimeFormat("es-MX", { weekday: "short", timeZone: "UTC" });
const hhmm = (iso: string, tz: string) =>
  new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date(iso));
const hora = (t: string) => t.slice(0, 5);
const resultado = (r: Resultado, distancia?: number | null) =>
  r === "dentro" ? "En el restaurante" : r === "qr" ? "con QR" : r === "sin_senal" ? "enviada sin señal" : r === "lejos" ? avisoTexto("lejos", distancia) : avisoTexto("sin_gps");

/** null = dia futuro con turno: todavia no se sabe. */
function estadoDia(d: MiAsistencia["semana"][number], hoy: string): Estado | null {
  if ((d.points ?? 0) >= 1) return "completo";
  if ((d.points ?? 0) > 0) return "medio";
  if (!d.turno) return "descanso";
  return d.day < hoy ? "falta" : null;
}

export function Marcar({ restaurantId, slug, data, pase, brandColor, timezone, medioH }: {
  restaurantId: string;
  slug: string;
  data: MiAsistencia;
  pase: string | null;
  brandColor: string;
  timezone: string;
  /** Horas de medio turno: una salida antes de eso cuenta 0. */
  medioH: number;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [escaneando, setEscaneando] = useState(false);
  const busy = useRef(false);
  const entrada = data.marcas.find((m) => m.day === data.hoy && m.kind === "entrada");
  const salida = data.marcas.findLast((m) => m.day === data.hoy && m.kind === "salida");
  const auto = useRef(false);
  const [confirmar, setConfirmar] = useState<{ h: number; pase: string | null; codigo: string | null; t: number } | null>(null);
  const [pendientes, setPendientes] = useState<Pendiente[]>([]);
  // Marcas guardadas sin señal del día laboral de hoy: cuentan como entrada (y salida) hasta que se envíen.
  const hoyP = pendientes.filter((p) => diaLaboral(p.at, timezone) === data.hoy);
  const entradaAt = entrada?.at ?? (hoyP[0] ? new Date(hoyP[0].at).toISOString() : undefined);
  const kind = entradaAt ? "salida" : "entrada";
  const terminado = !!salida || hoyP.length >= (entrada ? 1 : 2);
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

  useEffect(() => {
    const leer = () => setPendientes(leerPendientes(slug));
    leer();
    window.addEventListener(PENDIENTES_EVENTO, leer);
    return () => window.removeEventListener(PENDIENTES_EVENTO, leer);
  }, [slug]);

  // p = pase ya obtenido; null = sin señal al leer el QR (se guarda el código en el celular). t = hora en que se leyó el QR.
  function pedirMarca(p: string | null, codigo: string | null = null, t = ahora()) {
    if (terminado) return;
    const h = entradaAt ? horasSalidaTemprana(entradaAt, t, medioH) : null;
    if (h !== null) return void setConfirmar({ h, pase: p, codigo, t });
    void marcar(p, codigo, false, t);
  }

  function guardar(codigo: string, confirmada: boolean, t: number): boolean {
    const ok = guardarPendiente({ slug, codigo: codigo.toLowerCase(), at: t, confirmada });
    if (ok) toast.success("Sin señal: guardamos tu marca en este celular. Se enviará sola cuando vuelva la señal.");
    else toast.error(SIN_RED);
    return ok;
  }

  async function marcar(p: string | null, codigo: string | null, confirmada: boolean, t: number) {
    if (busy.current) return;
    // Con marcas guardadas de hoy esta también se guarda, para que lleguen en orden.
    if (codigo && hoyP.length > 0) {
      if (guardar(codigo, confirmada, t)) window.dispatchEvent(new Event(ENVIAR_EVENTO));
      return;
    }
    const sinRed = () => (codigo ? void guardar(codigo, confirmada, t) : void toast.error(SIN_CONEXION));
    if (!p || !navigator.onLine) return sinRed();
    busy.current = true;
    setSaving(true);
    try {
      const signal = senalLimite();
      const { data: rows, error } = await conLimite(createClient().rpc("marcar_asistencia", { p_restaurant: restaurantId, p_kind: kind, p_pase: p }).abortSignal(signal), signal);
      // Solo P0001 (regla de negocio) muestra su mensaje; cualquier otro error cuenta como falta de red.
      if (error) return esErrorDeNegocio(error) ? void toast.error(error.message) : sinRed();
      const nombre = kind === "entrada" ? "Entrada" : "Salida";
      const fila = rows?.[0];
      toast.success(fila ? `${nombre} registrada ${hhmm(fila.at, timezone)} · ${resultado(fila.result as Resultado, fila.distance_m)}` : `${nombre} registrada`);
      await soltarPase().catch(() => {}); // la marca ya quedó: soltar el pase no debe contradecirla
      router.refresh();
    } catch {
      sinRed();
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  function tocar() {
    const p = paseVigente(pase, restaurantId) ? pase : null;
    if (p) pedirMarca(p);
    else setEscaneando(true);
  }

  async function leido(texto: string) {
    const t = ahora(); // hora del escaneo: es la que se guarda si no hay señal
    setEscaneando(false);
    const codigo = codigoDeQr(texto, slug);
    if (!codigo) return void toast.error("Ese QR no es el de la entrada");
    if (!navigator.onLine) return pedirMarca(null, codigo, t);
    try {
      const signal = senalLimite();
      const { data: p, error } = await conLimite(createClient().rpc("pase_qr", { p_slug: slug, p_codigo: codigo }).abortSignal(signal), signal);
      if (error) return void (esErrorDeNegocio(error) ? toast.error(error.message) : pedirMarca(null, codigo, t));
      if (!p) return void toast.error("Ese QR ya cambió. Escanéalo otra vez.");
      pedirMarca(p, codigo, t);
    } catch {
      pedirMarca(null, codigo, t);
    }
  }

  // Con pase vigente (llegó por el QR): sin entrada hoy la marca sola; con entrada y sin salida pide la salida. Una vez (el ref aguanta el doble efecto de dev).
  useEffect(() => {
    if (!pase || !paseVigente(pase, restaurantId) || salida || auto.current) return;
    auto.current = true;
    // Con marcas guardadas de hoy no se marca sola: se mandan primero, en orden.
    if (leerPendientes(slug).some((p) => diaLaboral(p.at, timezone) === data.hoy)) return void window.dispatchEvent(new Event(ENVIAR_EVENTO));
    pedirMarca(pase); // eslint-disable-line react-hooks/set-state-in-effect -- marca sola una vez al llegar con pase
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const turno = data.turno
    ? `Tu turno de hoy: ${hora(data.turno.starts_at)} – ${data.turno.ends_at ? hora(data.turno.ends_at) : "cierre"}`
    : "Hoy no tienes turno";

  return (
    <div className="grid max-w-md gap-4">
      <section className="surface grid gap-4 p-4">
        {pendientes.length > 0 && (
          <div className="grid gap-2 rounded-md border p-3 text-sm">
            <p>Tienes una marca guardada de las {hhmm(new Date(pendientes[0].at).toISOString(), timezone)}. Se enviará sola cuando vuelva la señal.</p>
            <Button variant="outline" className="min-h-11" onClick={() => window.dispatchEvent(new CustomEvent(ENVIAR_EVENTO, { detail: { manual: true } }))}>Enviar ahora</Button>
          </div>
        )}
        <p className="text-sm text-muted-foreground">{turno}</p>
        {entrada && (
          <p className="font-semibold">
            {entrada.result === "qr" || entrada.result === "sin_senal" ? "Entrada registrada" : "Entraste a las"} {hhmm(entrada.at, timezone)} · {resultado(entrada.result, entrada.distance_m)}
          </p>
        )}
        {salida ? (
          <p className="font-semibold">Saliste a las {hhmm(salida.at, timezone)} · {resultado(salida.result, salida.distance_m)}</p>
        ) : terminado ? null : (
          <Button size="lg" className="min-h-14 w-full text-base" onClick={tocar} disabled={saving || viejo} aria-busy={saving}>
            {saving && <Loader2 className="animate-spin" strokeWidth={1.75} />}
            {kind === "entrada" ? "Marcar entrada" : "Marcar salida"}
          </Button>
        )}
        {viejo && <p className="text-sm text-muted-foreground">Actualizando tu pantalla…</p>}
        {!terminado && !paseVigente(pase, restaurantId) && <p className="text-center text-sm text-muted-foreground">Escanea el QR de la entrada</p>}
      </section>

      {confirmar !== null && (
        <Dialog open onOpenChange={(o) => !o && setConfirmar(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>¿Marcar salida?</DialogTitle>
              <DialogDescription>
                Llevas {Math.round(confirmar.h * 10) / 10} h desde tu entrada. Si marcas tu salida ahora, ese día cuenta como 0. ¿Marcar salida?
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Button className="min-h-11" onClick={() => { setConfirmar(null); void marcar(confirmar.pase, confirmar.codigo, true, confirmar.t); }}>Sí, marcar salida</Button>
              <Button variant="outline" className="min-h-11" onClick={() => setConfirmar(null)}>Cancelar</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {escaneando && <Escaner onTexto={(t) => void leido(t)} onCerrar={() => setEscaneando(false)} />}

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
