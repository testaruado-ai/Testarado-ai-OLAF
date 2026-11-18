"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ClipboardList } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
    void cambiar(async () => {
      const rs = await Promise.all(cambian.map(({ f, orden }) => supabase.from("task_templates").update({ orden }).eq("id", f.id).select("id")));
      return rs.find((r) => r.error || !r.data?.length) ?? rs[0];
    });
  }

  return (
    <>
      <Button variant="outline" className="min-h-11" onClick={abrir}>
        <ClipboardList strokeWidth={1.75} aria-hidden />
        Machote
      </Button>
      <Sheet open={abierto} onOpenChange={setAbierto}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Machote de tareas</SheetTitle>
            <SheetDescription>Las tareas que se repiten cada día en el área.</SheetDescription>
          </SheetHeader>
          <div className="grid gap-4 px-4 pb-6">
            <label className="grid gap-1 text-sm">
              Área
              <select className={CAMPO} value={area} disabled={ocupado} onChange={(e) => void elegirArea(e.target.value as AreaTarea)}>
                {AREAS_TAREAS.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
              </select>
            </label>

            <section className="grid gap-2 rounded-xl bg-muted p-3">
              <h3 className="text-sm font-semibold">Agregar tarea</h3>
              <select aria-label="Momento" className={CAMPO} value={nuevo.momento} disabled={ocupado} onChange={(e) => setNuevo({ ...nuevo, momento: e.target.value as Momento })}>
                {MOMENTOS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
              </select>
              <input aria-label="Texto de la tarea" className={CAMPO} maxLength={200} placeholder="Ej. Limpiar la barra" value={nuevo.texto} disabled={ocupado} onChange={(e) => setNuevo({ ...nuevo, texto: e.target.value })} />
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="checkbox" className="size-5 accent-primary" checked={nuevo.pide_foto} disabled={ocupado} onChange={(e) => setNuevo({ ...nuevo, pide_foto: e.target.checked })} />
                Pide foto
              </label>
              <Button className="min-h-11" disabled={ocupado || !textoValido(nuevo.texto)} onClick={agregar}>Agregar</Button>
            </section>

            {MOMENTOS.map(({ key, label }) => {
              const lista = delMomento(key);
              if (lista.length === 0) return null;
              return (
                <section key={key} className="grid gap-2">
                  <h3 className="text-sm font-semibold">{label}</h3>
                  <ul className="grid gap-2">
                    {lista.map((f, i) => (
                      <li key={f.id} className="grid gap-2 rounded-xl border p-3">
                        <input
                          key={`${f.id}-${v}`}
                          aria-label={`Texto: ${f.texto}`}
                          className={CAMPO}
                          maxLength={200}
                          defaultValue={f.texto}
                          disabled={ocupado}
                          onBlur={(e) => editar(f, { texto: e.target.value })}
                          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex min-h-11 items-center gap-3 text-sm">
                            <input type="checkbox" className="size-5 accent-primary" checked={f.pide_foto} disabled={ocupado} onChange={(e) => editar(f, { pide_foto: e.target.checked })} />
                            Pide foto
                          </label>
                          <div className="flex items-center gap-1">
                            <Button variant="outline" size="icon-lg" aria-label={`Subir: ${f.texto}`} disabled={ocupado || i === 0} onClick={() => mover(key, i, -1)}><ArrowUp /></Button>
                            <Button variant="outline" size="icon-lg" aria-label={`Bajar: ${f.texto}`} disabled={ocupado || i === lista.length - 1} onClick={() => mover(key, i, 1)}><ArrowDown /></Button>
                          </div>
                        </div>
                        {quitar === f.id ? (
                          <div className="grid gap-2 rounded-lg bg-muted p-3 text-sm">
                            <p>¿Quitar esta tarea del machote? Los días ya hechos se conservan.</p>
                            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                              <Button variant="ghost" className="min-h-11" disabled={ocupado} onClick={() => setQuitar(null)}>Cancelar</Button>
                              <Button variant="outline" className="min-h-11" disabled={ocupado} onClick={() => void cambiar(() => supabase.from("task_templates").update({ activa: false }).eq("id", f.id).select("id"))}>Quitar</Button>
                            </div>
                          </div>
                        ) : (
                          <Button variant="ghost" className="min-h-11 justify-self-start" disabled={ocupado} onClick={() => setQuitar(f.id)}>Quitar</Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            {filas.length === 0 && <p className="text-sm text-muted-foreground">Esta área no tiene tareas en el machote.</p>}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
