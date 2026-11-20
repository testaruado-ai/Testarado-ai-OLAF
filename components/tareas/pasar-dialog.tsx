"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { SIN_RED } from "./tareas";
import type { DiaTareas, Extra } from "./types";

export function PasarDialog({ extra, d, onListo }: { extra: Extra; d: DiaTareas; onListo: () => Promise<void> | void }) {
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const supabase = createClient();
  const otros = d.gente.filter((p) => p.con_cuenta && p.staff_id !== extra.para);

  async function pasar(staff: string, nombre: string) {
    if (ocupado) return;
    setOcupado(true);
    try {
      const { error } = await supabase.rpc("reasignar_extra", { p_extra: extra.id, p_staff: staff });
      if (error) return void toast.error(error.code === "P0001" ? error.message : error.code ? "No se pudo pasar la tarea. Intenta de nuevo." : SIN_RED);
      toast.success(`Tarea pasada a ${nombre}`);
      setAbierto(false);
      await onListo();
    } catch {
      toast.error(SIN_RED);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <Button variant="outline" className="mt-1 min-h-11" aria-label={`Pasar a… ${extra.texto}`} onClick={() => setAbierto(true)}>
        <Send strokeWidth={1.75} aria-hidden />
        Pasar a…
      </Button>
      <Dialog open={abierto} onOpenChange={(o) => !ocupado && setAbierto(o)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Pasar a…</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">{extra.texto}</p>
          <div className="grid gap-2">
            {otros.length === 0 && <p className="text-sm text-muted-foreground">No hay a quién pasarla.</p>}
            {otros.map((p) => (
              <Button key={p.staff_id} variant="outline" className="min-h-11 justify-start" disabled={ocupado} onClick={() => pasar(p.staff_id, p.nombre)}>{p.nombre}</Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
