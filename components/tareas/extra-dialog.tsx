"use client";

import { useRef, useState } from "react";
import { Clock, ListPlus, LoaderCircle, Moon, UserX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { CAMPO } from "./avisar-dialog";
import { estadoPersona, SIN_RED, sumaDias, textoValido } from "./tareas";
import type { DiaTareas, Persona } from "./types";

export function ExtraDialog({ restaurantId, d, onListo }: { restaurantId: string; d: DiaTareas; onListo: () => Promise<void> }) {
  const [abierto, setAbierto] = useState(false);
  const [manana, setManana] = useState(false);
  const [gente, setGente] = useState<Persona[]>(d.gente);
  const [staff, setStaff] = useState("");
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [carga, setCarga] = useState<"ok" | "cargando" | "error">("ok");
  const peticion = useRef(0); // solo cuenta la respuesta de la ultima eleccion
  const supabase = createClient();
  const dia = manana ? sumaDias(d.hoy, 1) : d.hoy;
  // Primero quien trabaja ese día, luego quien descansa y al final quien no tiene cuenta (sort estable: dentro, el mismo orden).
  const rango = (p: Persona) => (!p.con_cuenta ? 2 : p.turno ? 0 : 1);
  const lista = [...gente].sort((a, b) => rango(a) - rango(b));

  async function elegirDia(m: boolean) {
    const iso = m ? sumaDias(d.hoy, 1) : d.hoy;
    const mia = ++peticion.current;
    setManana(m);
    setStaff("");
    if (iso === d.day) {
      setGente(d.gente);
      return void setCarga("ok");
    }
    setCarga("cargando");
    try {
      const { data, error } = await supabase.rpc("tareas_del_dia", { p_restaurant: restaurantId, p_area: d.area, p_day: iso });
      if (mia !== peticion.current) return;
      if (error || !data) {
        toast.error(error?.code ? error.message : SIN_RED);
        return void setCarga("error");
      }
      setGente((data as unknown as DiaTareas).gente);
      setCarga("ok");
    } catch {
      if (mia !== peticion.current) return;
      toast.error(SIN_RED);
      setCarga("error");
    }
  }

  const cambiarAbierto = (o: boolean) => {
    peticion.current++;
    setAbierto(o);
  };

  async function asignar() {
    setOcupado(true);
    try {
      const { error } = await supabase.rpc("asignar_extra", { p_restaurant: restaurantId, p_staff: staff, p_day: dia, p_texto: texto.trim() });
      if (error) return void toast.error(!error.code ? SIN_RED : error.message);
      toast.success("Tarea extra asignada");
      setTexto("");
      setStaff("");
      cambiarAbierto(false);
      await onListo();
    } catch {
      toast.error(SIN_RED);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <Button variant="outline" className="min-h-11" onClick={() => { setAbierto(true); void elegirDia(false); }}>
        <ListPlus strokeWidth={1.75} aria-hidden />
        Tarea extra
      </Button>
      <Dialog open={abierto} onOpenChange={cambiarAbierto}>
        <DialogContent>
          <DialogHeader><DialogTitle>Tarea extra</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Día">
            <Button variant={manana ? "outline" : "default"} className="min-h-11" disabled={ocupado} aria-pressed={!manana} onClick={() => elegirDia(false)}>Hoy</Button>
            <Button variant={manana ? "default" : "outline"} className="min-h-11" disabled={ocupado} aria-pressed={manana} onClick={() => elegirDia(true)}>Mañana</Button>
          </div>
          <fieldset className="grid gap-1" disabled={ocupado || carga === "cargando"} aria-busy={carga === "cargando"}>
            <legend className="mb-1 flex items-center gap-2 text-sm">
              Persona
              {carga === "cargando" && <LoaderCircle className="size-4 animate-spin text-muted-foreground" strokeWidth={1.75} aria-label="Cargando" />}
            </legend>
            {carga === "error" && <p className="text-sm text-muted-foreground">No se pudo cargar la gente de ese día.</p>}
            {carga === "ok" && gente.length === 0 && <p className="text-sm text-muted-foreground">No hay personas en esta área.</p>}
            {/* Mientras carga el otro día, la lista se queda (apagada): quitarla hacía que el recuadro brincara. */}
            {carga !== "error" && (
              <div className={`grid max-h-72 gap-1 overflow-y-auto transition-opacity ${carga === "cargando" ? "opacity-50" : ""}`}>
                {lista.map((p) => {
                  const trabaja = p.con_cuenta && !!p.turno;
                  const icono = { className: "size-3.5 shrink-0", strokeWidth: 1.75, "aria-hidden": true } as const;
                  return (
                    <label
                      key={p.staff_id}
                      className={`flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors has-checked:border-brand has-checked:bg-brand/10 ${p.con_cuenta ? "cursor-pointer" : "opacity-50"}`}
                    >
                      <input type="radio" name="persona-extra" className="size-5 shrink-0 accent-primary" value={p.staff_id} disabled={!p.con_cuenta} checked={staff === p.staff_id} onChange={() => setStaff(p.staff_id)} />
                      <span className="min-w-0">
                        <span className="block font-medium">{p.nombre}</span>
                        <span className={`flex items-center gap-1 text-xs ${trabaja ? "font-medium text-[color-mix(in_oklab,var(--ok)_65%,black)]" : "text-muted-foreground"}`}>
                          {!p.con_cuenta ? <UserX {...icono} /> : p.turno ? <Clock {...icono} /> : <Moon {...icono} />}
                          {estadoPersona(p)}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </fieldset>
          <label className="grid gap-1 text-sm">
            Tarea
            <textarea className={CAMPO} rows={3} maxLength={200} value={texto} disabled={ocupado} onChange={(e) => setTexto(e.target.value)} />
          </label>
          <Button className="min-h-11" disabled={ocupado || carga !== "ok" || !staff || !textoValido(texto)} onClick={asignar}>Asignar</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
