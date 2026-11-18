"use client";

import { useRef, useState } from "react";
import { ListPlus } from "lucide-react";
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
          <fieldset className="grid gap-1" disabled={ocupado}>
            <legend className="mb-1 text-sm">Persona</legend>
            {carga === "cargando" && <p className="text-sm text-muted-foreground">Cargando…</p>}
            {carga === "error" && <p className="text-sm text-muted-foreground">No se pudo cargar la gente de ese día.</p>}
            {carga === "ok" && gente.length === 0 && <p className="text-sm text-muted-foreground">No hay personas en esta área.</p>}
            {carga === "ok" && gente.map((p) => (
              <label key={p.staff_id} className={`flex min-h-11 items-center gap-3 rounded-lg border px-3 py-2 text-sm ${p.con_cuenta ? "" : "opacity-50"}`}>
                <input type="radio" name="persona-extra" className="size-5 accent-primary" value={p.staff_id} disabled={!p.con_cuenta} checked={staff === p.staff_id} onChange={() => setStaff(p.staff_id)} />
                <span className="min-w-0">
                  <span className="block font-medium">{p.nombre}</span>
                  <span className="block text-xs text-muted-foreground">{estadoPersona(p)}</span>
                </span>
              </label>
            ))}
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
