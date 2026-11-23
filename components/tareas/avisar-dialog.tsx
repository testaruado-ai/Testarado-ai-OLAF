"use client";

import { useState } from "react";
import { Megaphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { SIN_RED, textoValido } from "./tareas";
import { AREAS_TAREAS, type DiaTareas } from "./types";

export const CAMPO = "w-full min-h-11 rounded-lg border border-input bg-transparent px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";

export function AvisarDialog({ restaurantId, d }: { restaurantId: string; d: DiaTareas }) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [area, setArea] = useState<string>(d.area);
  const [ocupado, setOcupado] = useState(false);

  async function enviar() {
    if (!textoValido(texto)) return void toast.error("Escribe el aviso (máximo 200 caracteres).");
    setOcupado(true);
    try {
      const { data, error } = await createClient().rpc("avisar_area", { p_restaurant: restaurantId, p_area: d.dueno ? area : d.area, p_texto: texto.trim() });
      if (error) return void toast.error(!error.code ? SIN_RED : error.message);
      if (data === 0) return void toast.error("Nadie en esta área tiene cuenta para recibir el aviso.");
      toast.success(`Aviso enviado a ${data === 1 ? "1 persona" : `${data} personas`}`);
      setTexto("");
      setAbierto(false);
    } catch {
      toast.error(SIN_RED);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <Button variant="outline" className="min-h-11" onClick={() => { setArea(d.area); setAbierto(true); }}>
        <Megaphone strokeWidth={1.75} aria-hidden />
        Avisar
      </Button>
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Avisar al área</DialogTitle>
            <DialogDescription>Le llega un aviso a cada persona con cuenta.</DialogDescription>
          </DialogHeader>
          {d.dueno && (
            <div className="grid gap-1 text-sm">
              <span id="avisar-area">Área</span>
              <Select value={area} onValueChange={(v) => setArea(String(v))} disabled={ocupado}>
                <SelectTrigger className="min-h-11 w-full" aria-labelledby="avisar-area">
                  <SelectValue>{area === "todas" ? "Todas" : AREAS_TAREAS.find((a) => a.key === area)?.label}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas</SelectItem>
                  {AREAS_TAREAS.map((a) => <SelectItem key={a.key} value={a.key}>{a.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <label className="grid gap-1 text-sm">
            Aviso
            <textarea className={CAMPO} rows={3} maxLength={200} value={texto} disabled={ocupado} onChange={(e) => setTexto(e.target.value)} />
          </label>
          <Button className="min-h-11" disabled={ocupado || !textoValido(texto)} onClick={enviar}>Enviar aviso</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
