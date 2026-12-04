"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { diasPermitidos, montoValido } from "@/lib/caja";
import { createClient } from "@/lib/supabase/client";
import { borrarFotoCaja, diaCorto, FOTO_FALLA, subirFotoCaja } from "./foto-caja";

const NO_GUARDA = "No se pudo guardar el gasto. Intenta de nuevo.";
const FOTO = "block min-h-11 w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-muted file:px-4 file:text-sm file:font-medium";

type Errores = { monto?: string; concepto?: string };

/** Alta de gasto del dueño: monto > 0, categoría, concepto, día (hoy y 7 anteriores) y foto opcional. */
export function GastoDialog({
  open,
  onOpenChange,
  restaurantId,
  hoy,
  categorias,
  onGuardado,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  restaurantId: string;
  hoy: string;
  categorias: string[];
  onGuardado: () => void;
}) {
  const [monto, setMonto] = useState("");
  const [categoria, setCategoria] = useState(categorias[0] ?? "");
  const [concepto, setConcepto] = useState("");
  const [day, setDay] = useState(hoy);
  const [foto, setFoto] = useState<File | null>(null);
  const [errores, setErrores] = useState<Errores>({});
  const [enviando, setEnviando] = useState(false);
  const lock = useRef(false);
  const inputFoto = useRef<HTMLInputElement>(null);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (lock.current) return;
    const err: Errores = {};
    const m = monto.trim();
    if (!montoValido(m) || Number(m) <= 0) err.monto = "Escribe el monto sin comas, mayor que 0, por ejemplo 350 o 350.50.";
    if (!concepto.trim()) err.concepto = "Escribe el concepto.";
    setErrores(err);
    if (Object.keys(err).length) return;

    lock.current = true;
    setEnviando(true);
    let path: string | null = null;
    try {
      if (foto) {
        try {
          path = await subirFotoCaja(foto, restaurantId, "gastos", day);
        } catch {
          return void toast.error(FOTO_FALLA);
        }
      }
      const { error } = await createClient().from("gastos").insert({
        restaurant_id: restaurantId,
        day,
        monto: Number(m),
        concepto: concepto.trim(),
        categoria,
        origen: "dueno",
        foto: path,
      });
      if (error) {
        // Con error de red ambiguo (sin code) el gasto pudo guardarse: la foto se queda, como en el corte.
        if (path && error.code) borrarFotoCaja(path);
        return void toast.error(NO_GUARDA);
      }
      toast.success("Gasto guardado.");
      setMonto("");
      setConcepto("");
      setFoto(null);
      if (inputFoto.current) inputFoto.current.value = "";
      onOpenChange(false);
      onGuardado();
    } catch {
      if (path) borrarFotoCaja(path);
      toast.error(NO_GUARDA);
    } finally {
      lock.current = false;
      setEnviando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !enviando && onOpenChange(o)}>
      <DialogContent className="glass max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Anotar gasto</DialogTitle>
          <DialogDescription>El gasto cuenta en la semana del día que elijas.</DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label htmlFor="gasto-monto" className="text-sm font-medium">Monto</label>
            <Input id="gasto-monto" className="min-h-11" inputMode="decimal" placeholder="0" value={monto} onChange={(e) => setMonto(e.target.value)} aria-invalid={!!errores.monto} aria-describedby={errores.monto ? "gasto-monto-err" : undefined} disabled={enviando} />
            {errores.monto && <p id="gasto-monto-err" className="text-sm text-destructive">{errores.monto}</p>}
          </div>
          <div className="space-y-1.5">
            <span id="gasto-cat" className="text-sm font-medium">Categoría</span>
            <Select value={categoria} onValueChange={(v) => setCategoria(String(v))} disabled={enviando}>
              <SelectTrigger className="min-h-11 w-full" aria-labelledby="gasto-cat">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categorias.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="gasto-concepto" className="text-sm font-medium">Concepto</label>
            <Input id="gasto-concepto" className="min-h-11" maxLength={80} value={concepto} onChange={(e) => setConcepto(e.target.value)} aria-invalid={!!errores.concepto} aria-describedby={errores.concepto ? "gasto-concepto-err" : undefined} disabled={enviando} />
            {errores.concepto && <p id="gasto-concepto-err" className="text-sm text-destructive">{errores.concepto}</p>}
          </div>
          <div className="space-y-1.5">
            <span id="gasto-dia" className="text-sm font-medium">Día</span>
            <Select value={day} onValueChange={(v) => setDay(String(v))} disabled={enviando}>
              <SelectTrigger className="min-h-11 w-full" aria-labelledby="gasto-dia">
                <SelectValue>{diaCorto(day)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {diasPermitidos(hoy).map((d) => (
                  <SelectItem key={d} value={d}>{diaCorto(d)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="gasto-foto" className="text-sm font-medium">Foto (opcional)</label>
            <input ref={inputFoto} id="gasto-foto" type="file" accept="image/*" capture="environment" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} disabled={enviando} className={FOTO} />
          </div>
          <Button type="submit" className="min-h-11 w-full" disabled={enviando}>{enviando ? "Guardando…" : "Guardar gasto"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
