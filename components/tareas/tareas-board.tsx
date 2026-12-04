"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Camera, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRealtime } from "@/lib/realtime";
import { createClient } from "@/lib/supabase/client";
import { TONES } from "@/components/pedido/tones";
import { reducirFoto, rutaFoto } from "./foto";
import { avance, avancesDe, etiquetaArea, etiquetaDia, hhmm, notaExtra, SIN_RED, sumaDias, trabajanHoy, type Avance } from "./tareas";
import { AvisarDialog } from "./avisar-dialog";
import { ExtraDialog } from "./extra-dialog";
import { Historial } from "./historial";
import { Machote } from "./machote";
import { PasarDialog } from "./pasar-dialog";
import { AREAS_TAREAS, MOMENTOS, type AreaTarea, type DiaTareas, type Extra, type Hecha, type Tarea } from "./types";

function Renglon({ texto, hecha, nota, tz, editable, ocupado, onMarcar, onVerFoto, cargandoFoto, pideFoto, children }: {
  texto: string;
  hecha: Hecha | null;
  nota?: string;
  tz: string;
  editable: boolean;
  ocupado: boolean;
  onMarcar: () => void;
  onVerFoto?: () => void;
  cargandoFoto?: boolean;
  pideFoto?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 py-1">
      <button
        type="button"
        role="checkbox"
        aria-checked={!!hecha}
        aria-label={pideFoto ? `${texto} (pide foto)` : texto}
        disabled={!editable || ocupado}
        onClick={onMarcar}
        className={`flex size-11 shrink-0 items-center justify-center rounded-lg border-2 transition-colors disabled:opacity-60 ${hecha ? `border-transparent ${TONES.ok}` : "border-border bg-background"}`}
      >
        {hecha && <Check className="size-5" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={`text-sm ${hecha ? "text-muted-foreground line-through" : "font-medium"}`}>
          {texto}
          {pideFoto && <Camera className="ml-1.5 inline size-4 align-text-bottom text-muted-foreground" strokeWidth={1.75} aria-hidden />}
        </p>
        {nota && <p className="text-xs text-muted-foreground">{nota}</p>}
        {hecha && <p className="text-xs text-muted-foreground">{hecha.por} {hhmm(hecha.a_las, tz)}</p>}
        {onVerFoto && <button type="button" disabled={cargandoFoto} aria-label={`Ver foto de ${texto}`} onClick={onVerFoto} className="inline-flex min-h-11 min-w-11 items-center text-xs font-medium text-primary underline underline-offset-2">Ver foto</button>}
        {children}
      </div>
    </li>
  );
}

export function TareasBoard({ restaurantId, inicial, avancesIniciales, areas, miStaffId, timezone }: {
  slug: string;
  restaurantId: string;
  inicial: DiaTareas;
  avancesIniciales: Partial<Record<AreaTarea, Avance>>;
  areas: AreaTarea[];
  miStaffId: string | null;
  timezone: string;
}) {
  const [d, setD] = useState(inicial);
  const [avances, setAvances] = useState(avancesIniciales);
  const [ocupado, setOcupado] = useState(false);
  const [foto, setFoto] = useState<{ url: string; texto: string } | null>(null);
  const [cargandoFoto, setCargandoFoto] = useState(false);
  const [desmarcar, setDesmarcar] = useState<string | null>(null);
  const [version, setVersion] = useState(0); // sube tras cada accion, para refrescar el Historial
  const pendiente = useRef<string | null>(null);
  const inputFoto = useRef<HTMLInputElement>(null);
  const peticion = useRef(0); // solo cuenta la respuesta de la ultima carga
  const enVuelo = useRef(0); // cargas en curso: la señal en vivo espera a que terminen
  const supabase = createClient();
  const editable = d.day === d.hoy;
  const verDias = d.dueno || d.cabeza;

  /** Sin day = hoy. Otro dia (u hoy de nuevo): todas las areas a la vez, para el avance de cada pestaña. */
  async function cargar(area: AreaTarea, day?: string, enVivo = false) {
    const mia = ++peticion.current;
    const lista = day === d.day ? [area] : areas;
    enVuelo.current += 1;
    const rs = await Promise.all(lista.map((a) => supabase.rpc("tareas_del_dia", { p_restaurant: restaurantId, p_area: a, p_day: day }))).finally(() => {
      enVuelo.current -= 1;
    });
    if (mia !== peticion.current) return;
    const dias = rs.map((r) => (r.error ? null : (r.data as unknown as DiaTareas | null)));
    const i = lista.indexOf(area);
    const nuevo = dias[i];
    if (!nuevo) {
      const { error } = rs[i];
      return void toast.error(error?.code === undefined && error ? SIN_RED : (error?.message ?? SIN_RED));
    }
    setD(nuevo);
    setAvances((prev) => ({ ...(day === d.day ? prev : {}), ...avancesDe(dias) }));
    if (!enVivo) setDesmarcar(null); // la recarga en vivo no cierra un "¿Desmarcar?" abierto
  }

  // La app se queda abierta de un dia para otro: al volver a verla, si mostraba hoy, se vuelve a leer hoy.
  // El personal en "Mañana": si el dia laboral ya cambio (6:00), Mañana pasa a ser Hoy.
  const alVolver = useEffectEvent(async () => {
    if (document.visibilityState !== "visible") return;
    if (d.day === d.hoy) return void cargar(d.area);
    if (verDias) return;
    const { data } = await supabase.rpc("tareas_del_dia", { p_restaurant: restaurantId, p_area: d.area, p_day: undefined });
    if ((data as unknown as DiaTareas | null)?.hoy !== d.hoy) void cargar(d.area);
  });
  useEffect(() => {
    const onVisible = () => alVolver();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // En vivo: cuando alguien del área marca, desmarca o recibe una tarea, la lista se vuelve a leer sola.
  // El contador junta las señales de 400 ms; al disparar se lee lo que se esté viendo en ese momento.
  const [pulsos, setPulsos] = useState(0);
  // Con una carga en curso (cambio de día o de pestaña) se espera otra vuelta: si no, esta lectura le ganaría y el toque se perdería.
  const recargar = useEffectEvent(() => (enVuelo.current ? setPulsos((x) => x + 1) : void cargar(d.area, d.day, true)));
  useEffect(() => {
    if (!pulsos) return;
    const t = setTimeout(recargar, 400);
    return () => clearTimeout(t);
  }, [pulsos]);
  useRealtime("pulsos", restaurantId, (p) => {
    const n = p.new as { tema?: string; ambito?: string } | null;
    if (n?.tema === "tareas" && n.ambito === d.area) setPulsos((x) => x + 1);
  });

  const borrarFoto = (path: string) => void supabase.storage.from("tareas").remove([path]).then(undefined, () => {});

  async function marcar(llamar: () => PromiseLike<{ data?: unknown; error: { code?: string; message: string } | null }>) {
    if (!editable) return;
    setOcupado(true);
    try {
      const { data, error } = await llamar();
      if (error) toast.error(!error.code ? SIN_RED : error.message);
      // Foto que ya no sirve: la de la marca quitada, o la mia si otro marco primero.
      const borrar = (data as { foto_borrar?: string | null } | null)?.foto_borrar;
      if (borrar) borrarFoto(borrar);
      // Si ya cambio el dia, se carga el de hoy (sin day), no otra vez el de ayer.
      await cargar(d.area, error?.message === "Ya cambió el día. Recarga." ? undefined : d.day);
    } catch {
      toast.error(SIN_RED);
    } finally {
      setVersion((v) => v + 1);
      setOcupado(false);
    }
  }

  const marcarTarea = (id: string, hecha: boolean) =>
    marcar(() => supabase.rpc("marcar_tarea", { p_template: id, p_day: d.day, p_hecha: !hecha }));
  async function subirYMarcar(id: string, file: File) {
    const path = rutaFoto(restaurantId, d.area, d.day);
    await marcar(async () => {
      try {
        const { error } = await supabase.storage.from("tareas").upload(path, await reducirFoto(file), { contentType: "image/jpeg" });
        if (error) throw error;
      } catch {
        return { error: { code: "foto", message: "No se pudo subir la foto. Intenta de nuevo." } };
      }
      const res = await supabase.rpc("marcar_tarea", { p_template: id, p_day: d.day, p_hecha: true, p_foto: path });
      if (res.error) borrarFoto(path);
      return res;
    });
  }

  function alElegirFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite elegir el mismo archivo otra vez
    const id = pendiente.current;
    pendiente.current = null;
    if (file && id) void subirYMarcar(id, file);
  }

  async function verFoto(path: string, texto: string) {
    setCargandoFoto(true);
    try {
      const { data, error } = await supabase.storage.from("tareas").createSignedUrl(path, 3600);
      if (error || !data?.signedUrl) throw error ?? new Error("sin url");
      setFoto({ url: data.signedUrl, texto });
    } catch {
      toast.error("No se pudo abrir la foto.");
    } finally {
      setCargandoFoto(false);
    }
  }

  const clicTarea = (t: Tarea) => {
    if (t.pide_foto && !t.hecha) {
      pendiente.current = t.id;
      inputFoto.current?.click();
    } else if (t.hecha?.foto) setDesmarcar(t.id); // desmarcar borra la foto: se pregunta antes
    else void marcarTarea(t.id, !!t.hecha);
  };

  const marcarExtra = (e: Extra) => marcar(() => supabase.rpc("marcar_extra", { p_extra: e.id, p_day: d.day, p_hecha: !e.hecha }));

  const { hechas, total } = avance(d);
  const paraTi = d.extras.filter((e) => e.para === miStaffId);
  const delArea = d.extras.filter((e) => e.para !== miStaffId);
  const puedePasar = verDias && (d.day === d.hoy || d.day === sumaDias(d.hoy, 1));
  const extraRenglon = (e: Extra, nota?: string) => (
    <Renglon key={e.id} texto={e.texto} hecha={e.hecha} nota={nota} tz={timezone} editable={editable} ocupado={ocupado} onMarcar={() => marcarExtra(e)}>
      {puedePasar && !e.hecha && <PasarDialog extra={e} d={d} onListo={async () => { await cargar(d.area, d.day); setVersion((v) => v + 1); }} />}
    </Renglon>
  );

  return (
    <div className="space-y-4">
      <input ref={inputFoto} type="file" accept="image/*" capture="environment" className="hidden" onChange={alElegirFoto} />
      {verDias && (
        <div className="flex flex-wrap gap-2">
          {d.dueno && <Machote restaurantId={restaurantId} areaInicial={d.area} onCambio={() => cargar(d.area, d.day)} />}
          <ExtraDialog restaurantId={restaurantId} d={d} onListo={() => cargar(d.area, d.day)} />
          <AvisarDialog restaurantId={restaurantId} d={d} />
        </div>
      )}
      {areas.length > 1 && (
        <Tabs value={d.area} onValueChange={(a) => cargar(a as AreaTarea, d.day)}>
          <TabsList className="h-auto w-full sm:w-fit">
            {AREAS_TAREAS.filter((a) => areas.includes(a.key)).map((a) => {
              const av = avances[a.key];
              return (
                <TabsTrigger key={a.key} value={a.key} aria-label={etiquetaArea(a.label, av)} className="min-h-11 flex-col gap-0 px-3 py-1">
                  {a.label}
                  {av && <span className="text-xs font-normal text-muted-foreground">{av.hechas} de {av.total}</span>}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </Tabs>
      )}

      <div className="flex items-center justify-between gap-2">
        {verDias ? (
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon-lg" aria-label="Día anterior" onClick={() => cargar(d.area, sumaDias(d.day, -1))}>
              <ChevronLeft />
            </Button>
            <span className="min-w-28 text-center text-sm font-medium">{etiquetaDia(d)}</span>
            <Button variant="outline" size="icon-lg" aria-label="Día siguiente" disabled={d.day >= sumaDias(d.hoy, 1)} onClick={() => cargar(d.area, sumaDias(d.day, 1))}>
              <ChevronRight />
            </Button>
          </div>
        ) : (
          <div className="flex gap-2" role="group" aria-label="Día">
            {[{ dia: d.hoy, texto: "Hoy" }, { dia: sumaDias(d.hoy, 1), texto: "Mañana" }].map((b) => (
              <Button key={b.texto} variant={d.day === b.dia ? "default" : "outline"} className="min-h-11 px-5" aria-pressed={d.day === b.dia} onClick={() => d.day !== b.dia && cargar(d.area, b.dia)}>
                {b.texto}
              </Button>
            ))}
          </div>
        )}
        <span className={`rounded-full px-3 py-1 text-xs font-medium ${total > 0 && hechas === total ? TONES.ok : TONES.ref}`}>{hechas} de {total}</span>
      </div>
      {!editable && (
        <p className="text-xs text-muted-foreground">
          {!verDias && d.day === sumaDias(d.hoy, 1) ? "Solo para ver. Se activa mañana a las 6:00." : "Solo lectura: solo se marca el día de hoy."}
        </p>
      )}

      {paraTi.length > 0 && (
        <section className="surface p-4">
          <h2 className="text-sm font-semibold">Para ti</h2>
          <ul>{paraTi.map((e) => extraRenglon(e, `De ${e.de_nombre}`))}</ul>
        </section>
      )}

      {MOMENTOS.map(({ key, label }) => {
        const m = d.momentos.find((x) => x.momento === key);
        if (!m) return null;
        const gente = trabajanHoy(d, key === "cierre");
        return (
          <section key={key} className="surface p-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold">{label}</h2>
              <span className="text-xs text-muted-foreground">{m.tareas.filter((t) => t.hecha).length} de {m.tareas.length}</span>
            </div>
            {gente && <p className="text-xs text-muted-foreground">{gente}</p>}
            <ul className="mt-2">
              {m.tareas.map((t) => (
                <Renglon key={t.id} texto={t.texto} hecha={t.hecha} pideFoto={t.pide_foto} tz={timezone} editable={editable} ocupado={ocupado} onMarcar={() => clicTarea(t)} cargandoFoto={cargandoFoto} onVerFoto={verDias && t.hecha?.foto ? () => verFoto(t.hecha!.foto!, t.texto) : undefined}>
                  {desmarcar === t.id && editable && t.hecha?.foto && (
                    <div className="mt-2 grid gap-2 rounded-lg bg-muted p-3 text-sm">
                      <p>¿Desmarcar? Se borrará la foto.</p>
                      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                        <Button variant="ghost" className="min-h-11" disabled={ocupado} onClick={() => setDesmarcar(null)}>Cancelar</Button>
                        <Button variant="outline" className="min-h-11" disabled={ocupado} onClick={() => { setDesmarcar(null); void marcarTarea(t.id, true); }}>Desmarcar</Button>
                      </div>
                    </div>
                  )}
                </Renglon>
              ))}
            </ul>
          </section>
        );
      })}

      {delArea.length > 0 && (
        <section className="surface p-4">
          <h2 className="text-sm font-semibold">Extras del área</h2>
          <ul>{delArea.map((e) => extraRenglon(e, notaExtra(e, timezone)))}</ul>
        </section>
      )}

      <Dialog open={!!foto} onOpenChange={(o) => !o && setFoto(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{foto?.texto}</DialogTitle></DialogHeader>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {foto && <img src={foto.url} alt={`Foto de ${foto.texto}`} className="mx-auto max-h-[70vh] w-full object-contain" />}
        </DialogContent>
      </Dialog>

      {total === 0 && <p className="surface p-6 text-center text-muted-foreground">No hay tareas para este día.</p>}

      {verDias && <Historial restaurantId={restaurantId} d={d} tz={timezone} version={version} />}
    </div>
  );
}
