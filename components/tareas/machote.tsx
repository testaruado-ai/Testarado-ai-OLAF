"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Camera, ClipboardList, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { createClient } from "@/lib/supabase/client";
import { CAMPO } from "./avisar-dialog";
import { moverEn, SIN_RED, textoValido } from "./tareas";
import { AREAS_TAREAS, MOMENTOS, type AreaTarea, type Momento } from "./types";

type Plantilla = { id: string; momento: Momento; texto: string; orden: number; pide_foto: boolean };

export function Machote({ restaurantId, areaInicial, onCambio }: { restaurantId: string; areaInicial: AreaTarea; onCambio: () => Promise<void> }) {
  const [abierto, setAbierto] = useState(false);
  const [area, setArea] = useState<AreaTarea>(areaInicial);
  const [filas, setFilas] = useState<Plantilla[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [v, setV] = useState(0); // fuerza que los campos de texto vuelvan al valor guardado
  const [quitar, setQuitar] = useState<string | null>(null);
  // Las flechas solo salen al tocar "Cambiar orden" en un momento: solas en cada tarjeta confundían (pedido de Alex).
  const [ordenando, setOrdenando] = useState<Momento | null>(null);
  const [movida, setMovida] = useState<string | null>(null); // se ilumina un momento para ver a dónde quedó
  const [nuevo, setNuevo] = useState<{ momento: Momento; texto: string; pide_foto: boolean }>({ momento: "apertura", texto: "", pide_foto: false });
  const supabase = createClient();

  async function leer(a: AreaTarea) {
    const { data, error } = await supabase
      .from("task_templates")
      .select("id, momento, texto, orden, pide_foto")
      .eq("restaurant_id", restaurantId)
      .eq("area", a)
      .eq("activa", true)
      .order("orden")
      .order("created_at");
    if (error || !data) return void toast.error(!error?.code ? SIN_RED : error.message);
    setFilas(data as Plantilla[]);
  }

  /** Corre una escritura: bloquea botones, avisa errores y vuelve a leer machote y tablero. */
  async function cambiar(escribir: () => PromiseLike<{ data: unknown[] | null; error: { code?: string; message: string } | null }>) {
    setOcupado(true);
    try {
      const { data, error } = await escribir();
      if (error) toast.error(!error.code ? SIN_RED : error.message);
      else if (data && data.length === 0) toast.error("No se pudo guardar el cambio.");
      await leer(area);
      await onCambio();
    } catch {
      toast.error(SIN_RED);
    } finally {
      setOcupado(false);
      setQuitar(null);
      setV((n) => n + 1);
    }
  }

  async function elegirArea(a: AreaTarea) {
    setArea(a);
    setQuitar(null);
    setOrdenando(null);
    setOcupado(true);
    try {
      await leer(a);
    } catch {
      toast.error(SIN_RED);
    } finally {
      setOcupado(false);
    }
  }

  function abrir() {
    setAbierto(true);
    void elegirArea(areaInicial);
  }

  const delMomento = (m: Momento) => filas.filter((f) => f.momento === m);

  function agregar() {
    if (!textoValido(nuevo.texto)) return void toast.error("Escribe la tarea (máximo 200 caracteres).");
    const orden = Math.max(-1, ...delMomento(nuevo.momento).map((f) => f.orden)) + 1;
    void cambiar(async () => {
      const r = await supabase.from("task_templates").insert({ restaurant_id: restaurantId, area, momento: nuevo.momento, texto: nuevo.texto.trim(), orden, pide_foto: nuevo.pide_foto, activa: true }).select("id");
      if (!r.error) setNuevo({ ...nuevo, texto: "", pide_foto: false });
      return r;
    });
  }

  function editar(f: Plantilla, cambios: Partial<Pick<Plantilla, "texto" | "pide_foto">>) {
    if (cambios.texto !== undefined) {
      if (cambios.texto.trim() === f.texto) return;
      if (!textoValido(cambios.texto)) return void (toast.error("La tarea debe tener de 1 a 200 caracteres."), setV((n) => n + 1));
      cambios = { ...cambios, texto: cambios.texto.trim() };
    }
    void cambiar(() => supabase.from("task_templates").update(cambios).eq("id", f.id).select("id"));
  }

  function mover(m: Momento, i: number, delta: -1 | 1) {
    const lista = delMomento(m);
    const nueva = moverEn(lista, i, delta);
    const cambian = nueva.map((f, orden) => ({ f, orden })).filter(({ f, orden }) => f.orden !== orden);
    if (cambian.length === 0) return;
    const id = lista[i].id;
    setMovida(id);
    void cambiar(async () => {
      const rs = await Promise.all(cambian.map(({ f, orden }) => supabase.from("task_templates").update({ orden }).eq("id", f.id).select("id")));
      return rs.find((r) => r.error || !r.data?.length) ?? rs[0];
    }).then(() => setTimeout(() => setMovida((m) => (m === id ? null : m)), 1500)); // se apaga ya en su nuevo lugar
  }

  return (
    <>
      <Button variant="outline" className="min-h-11" onClick={abrir}>
        <ClipboardList strokeWidth={1.75} aria-hidden />
        Tareas globales
      </Button>
      <Sheet open={abierto} onOpenChange={setAbierto}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Tareas globales</SheetTitle>
            <SheetDescription>Se repiten cada día y son para todos los del área; las marca quien las haga.</SheetDescription>
          </SheetHeader>
          <div className="grid gap-4 px-4 pb-6">
            <div className="grid gap-1 text-sm">
              <span id="machote-area">Área</span>
              <Select value={area} onValueChange={(v) => void elegirArea(v as AreaTarea)} disabled={ocupado}>
                <SelectTrigger className="min-h-11 w-full" aria-labelledby="machote-area">
                  <SelectValue>{AREAS_TAREAS.find((a) => a.key === area)?.label}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {AREAS_TAREAS.map((a) => <SelectItem key={a.key} value={a.key}>{a.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <section className="grid gap-2 rounded-xl bg-muted p-3">
              <h3 className="text-sm font-semibold">Agregar tarea</h3>
              <Select value={nuevo.momento} onValueChange={(v) => setNuevo({ ...nuevo, momento: v as Momento })} disabled={ocupado}>
                <SelectTrigger className="min-h-11 w-full bg-background" aria-label="Momento">
                  <SelectValue>{MOMENTOS.find((m) => m.key === nuevo.momento)?.label}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {MOMENTOS.map((m) => <SelectItem key={m.key} value={m.key}>{m.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <input aria-label="Texto de la tarea" className={CAMPO} maxLength={200} placeholder="Ej. Limpiar la barra" value={nuevo.texto} disabled={ocupado} onChange={(e) => setNuevo({ ...nuevo, texto: e.target.value })} />
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" className="size-5 accent-primary" checked={nuevo.pide_foto} disabled={ocupado} onChange={(e) => setNuevo({ ...nuevo, pide_foto: e.target.checked })} />
                <Camera className="size-4 text-brand" strokeWidth={1.75} aria-hidden />
                Pide foto
              </label>
              <Button className="min-h-11" disabled={ocupado || !textoValido(nuevo.texto)} onClick={agregar}>Agregar</Button>
            </section>

            {MOMENTOS.map(({ key, label }) => {
              const lista = delMomento(key);
              if (lista.length === 0) return null;
              const enOrden = ordenando === key;
              const numero = (i: number) => (
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-cream text-sm font-medium tabular-nums text-brand" aria-hidden>
                  {i + 1}
                </span>
              );
              return (
                <section key={key} className="grid gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">{label}</h3>
                    {lista.length > 1 && (
                      <Button
                        variant={enOrden ? "default" : "outline"}
                        className="min-h-11"
                        disabled={ocupado}
                        onClick={() => setOrdenando(enOrden ? null : key)}
                      >
                        {enOrden ? "Listo" : <><ArrowUpDown strokeWidth={1.75} aria-hidden />Cambiar orden</>}
                      </Button>
                    )}
                  </div>
                  {enOrden && <p className="text-sm text-muted-foreground">Así salen en el día, de arriba hacia abajo. Sube o baja cada tarea.</p>}
                  <ul className="grid gap-2">
                    {lista.map((f, i) =>
                      enOrden ? (
                        <li
                          key={f.id}
                          className={`grid gap-2 rounded-xl border border-brand/35 p-3 transition-colors duration-500 ${movida === f.id ? "bg-brand/10" : ""}`}
                        >
                          <div className="flex items-center gap-2">
                            {numero(i)}
                            <span className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{f.texto}</span>
                          </div>
                          {/* Abajo y a lo ancho: en el panel del celular, junto al nombre lo partían letra por letra. */}
                          <div className="grid grid-cols-2 gap-2">
                            <Button variant="outline" className="min-h-11" aria-label={`Subir: ${f.texto}`} disabled={ocupado || i === 0} onClick={() => mover(key, i, -1)}>
                              <ArrowUp strokeWidth={1.75} aria-hidden />
                              Subir
                            </Button>
                            <Button variant="outline" className="min-h-11" aria-label={`Bajar: ${f.texto}`} disabled={ocupado || i === lista.length - 1} onClick={() => mover(key, i, 1)}>
                              <ArrowDown strokeWidth={1.75} aria-hidden />
                              Bajar
                            </Button>
                          </div>
                        </li>
                      ) : (
                      <li key={f.id} className="grid gap-2 rounded-xl border p-3">
                        <div className="flex items-center gap-2">
                          {numero(i)}
                          <input
                            key={`${f.id}-${v}`}
                            aria-label={`Texto: ${f.texto}`}
                            className={`${CAMPO} min-w-0 flex-1`}
                            maxLength={200}
                            defaultValue={f.texto}
                            disabled={ocupado}
                            onBlur={(e) => editar(f, { texto: e.target.value })}
                            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex min-h-11 items-center gap-3 text-sm">
                            <input type="checkbox" className="size-5 accent-primary" checked={f.pide_foto} disabled={ocupado} onChange={(e) => editar(f, { pide_foto: e.target.checked })} />
                            <Camera className="size-4 text-brand" strokeWidth={1.75} aria-hidden />
                            Pide foto
                          </label>
                          {quitar !== f.id && (
                            <Button variant="destructive" className="min-h-11" disabled={ocupado} onClick={() => setQuitar(f.id)}>
                              <Trash2 strokeWidth={1.75} aria-hidden />
                              Quitar
                            </Button>
                          )}
                        </div>
                        {quitar === f.id && (
                          <div className="grid gap-2 rounded-lg bg-muted p-3 text-sm">
                            <p>¿Quitar esta tarea de las globales? Los días ya hechos se conservan.</p>
                            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                              <Button variant="ghost" className="min-h-11" disabled={ocupado} onClick={() => setQuitar(null)}>Cancelar</Button>
                              <Button variant="destructive" className="min-h-11" disabled={ocupado} onClick={() => void cambiar(() => supabase.from("task_templates").update({ activa: false }).eq("id", f.id).select("id"))}>
                                <Trash2 strokeWidth={1.75} aria-hidden />
                                Quitar
                              </Button>
                            </div>
                          </div>
                        )}
                      </li>
                      ),
                    )}
                  </ul>
                </section>
              );
            })}
            {filas.length === 0 && <p className="text-sm text-muted-foreground">Esta área no tiene tareas globales.</p>}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
