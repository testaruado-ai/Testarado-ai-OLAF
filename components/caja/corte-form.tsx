"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { diasPermitidos, montoValido, sufijoEstado, type Corte } from "@/lib/caja";
import { round2 } from "@/lib/reglas/dinero";
import { createClient } from "@/lib/supabase/client";
import { borrarFotoCaja, diaCorto, FOTO_FALLA, subirFotoCaja } from "./foto-caja";

const CAMPOS = [
  // De dónde sale cada monto en el corte Z de Wansoft. Las tarjetas van sin propina: así la suma da su "Total de Venta c/Impts".
  ["cash", "Efectivo", "Wansoft: Ventas por forma de pago › Efectivo"],
  ["cash_tips", "Propina en efectivo", "Wansoft: Propina por forma de pago › Efectivo"],
  ["debit", "Débito", "Wansoft: Ventas por forma de pago › Tarjeta de débito (sin propina)"],
  ["debit_tips", "Propina débito", "Wansoft: Propina por forma de pago › Tarjeta de débito (0 si no hubo)"],
  ["credit", "Crédito", "Wansoft: Ventas por forma de pago › Tarjeta de crédito (sin propina)"],
  ["credit_tips", "Propina crédito", "Wansoft: Propina por forma de pago › Tarjeta de crédito (0 si no hubo)"],
  ["bebidas", "Venta de bebidas (opcional)", "Wansoft: la parte de bebidas de la venta del día, con IVA"],
] as const;
type Campo = (typeof CAMPOS)[number][0];
const NO_GUARDA = "No se pudo enviar el corte. Intenta de nuevo.";

const texto = (c?: Corte) => ({
  cash: c ? String(c.cash) : "",
  cash_tips: c ? String(c.cash_tips) : "",
  debit: c ? String(c.debit) : "",
  debit_tips: c?.debit_tips ? String(c.debit_tips) : "", // vacío si era 0: un corte de antes de estos campos no se reenvía en 0 sin que alguien lo escriba
  credit: c ? String(c.credit) : "",
  credit_tips: c?.credit_tips ? String(c.credit_tips) : "",
  bebidas: c?.bebidas == null ? "" : String(c.bebidas),
});

export function CorteForm({
  restaurantId,
  hoy,
  cortes,
  onEnviado,
}: {
  restaurantId: string;
  hoy: string;
  cortes: Corte[];
  onEnviado: () => void;
}) {
  const dias = diasPermitidos(hoy);
  const [day, setDay] = useState(hoy);
  const existente = cortes.find((c) => c.day === day);
  const [montos, setMontos] = useState(texto(existente));
  const [nota, setNota] = useState(existente?.nota ?? "");
  const [foto, setFoto] = useState<File | null>(null);
  const [errores, setErrores] = useState<Partial<Record<Campo | "foto", string>>>({});
  const [enviando, setEnviando] = useState(false);
  const lock = useRef(false); // el estado no frena dos toques en el mismo render
  const inputFoto = useRef<HTMLInputElement>(null);

  function cambiarDia(d: string) {
    const c = cortes.find((x) => x.day === d);
    setDay(d);
    setMontos(texto(c));
    setNota(c?.nota ?? "");
    setFoto(null);
    setErrores({});
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (lock.current) return;
    const err: typeof errores = {};
    for (const [k] of CAMPOS) {
      if (k === "bebidas" && !montos.bebidas.trim()) continue; // opcional
      if (!montoValido(montos[k].trim())) err[k] = "Escribe el monto sin comas, por ejemplo 1500 o 1500.50.";
    }
    const bebidas = montos.bebidas.trim() ? Number(montos.bebidas.trim()) : null;
    const venta = round2(Number(montos.cash.trim()) + Number(montos.debit.trim()) + Number(montos.credit.trim()));
    if (!err.bebidas && bebidas !== null && bebidas > venta) err.bebidas = "La venta de bebidas no puede ser mayor que la venta del día (efectivo + débito + crédito).";
    if (!foto) err.foto = "Agrega la foto del corte.";
    setErrores(err);
    if (Object.keys(err).length || !foto) return;

    lock.current = true;
    setEnviando(true);
    let path: string | null = null;
    try {
      try {
        path = await subirFotoCaja(foto, restaurantId, "cortes", day);
      } catch {
        return void toast.error(FOTO_FALLA);
      }
      const { error } = await createClient().rpc("enviar_corte", {
        p_restaurant: restaurantId,
        p_day: day,
        p_cash: Number(montos.cash.trim()),
        p_cash_tips: Number(montos.cash_tips.trim()),
        p_debit: Number(montos.debit.trim()),
        p_credit: Number(montos.credit.trim()),
        p_credit_tips: Number(montos.credit_tips.trim()),
        p_debit_tips: Number(montos.debit_tips.trim()),
        p_nota: nota.trim() || null,
        p_foto: path,
        p_bebidas: bebidas,
      });
      if (error) {
        // Con error de red ambiguo (sin code) el corte pudo guardarse: la foto se queda.
        if (error.code) borrarFotoCaja(path);
        return void toast.error(error.code === "P0001" ? error.message : NO_GUARDA);
      }
      toast.success("Corte enviado. Andrés lo revisa.");
      setFoto(null);
      if (inputFoto.current) inputFoto.current.value = "";
      onEnviado();
    } catch {
      if (path) borrarFotoCaja(path);
      toast.error(NO_GUARDA);
    } finally {
      lock.current = false;
      setEnviando(false);
    }
  }

  const aprobado = existente?.estado === "aprobado";
  return (
    <form onSubmit={enviar} className="surface space-y-4 p-4" noValidate>
      <h2 className="text-base font-semibold">Enviar corte</h2>
      <div className="space-y-1.5">
        <span id="corte-dia" className="text-sm font-medium">Día</span>
        <Select value={day} onValueChange={(v) => cambiarDia(String(v))} disabled={enviando}>
          <SelectTrigger className="min-h-11 w-full" aria-labelledby="corte-dia">
            <SelectValue>{diaCorto(day)}{sufijoEstado(day, cortes)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {dias.map((d) => (
              <SelectItem key={d} value={d}>{diaCorto(d)}{sufijoEstado(d, cortes)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {aprobado ? (
        <p className="rounded-lg bg-muted p-3 text-sm font-medium">Aprobado</p>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CAMPOS.map(([k, etiqueta, deDonde]) => (
              <div key={k} className="space-y-1.5">
                <label htmlFor={`corte-${k}`} className="text-sm font-medium">{etiqueta}</label>
                <Input
                  id={`corte-${k}`}
                  className="min-h-11"
                  inputMode="decimal"
                  placeholder="0"
                  value={montos[k]}
                  onChange={(e) => setMontos({ ...montos, [k]: e.target.value })}
                  aria-invalid={!!errores[k]}
                  aria-describedby={errores[k] ? `corte-${k}-ayuda corte-${k}-err` : `corte-${k}-ayuda`}
                  disabled={enviando}
                />
                <p id={`corte-${k}-ayuda`} className="text-xs text-muted-foreground">{deDonde}</p>
                {errores[k] && <p id={`corte-${k}-err`} className="text-sm text-destructive">{errores[k]}</p>}
              </div>
            ))}
          </div>
          <div className="space-y-1.5">
            <label htmlFor="corte-nota" className="text-sm font-medium">Nota (opcional)</label>
            <Input id="corte-nota" className="min-h-11" maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} disabled={enviando} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="corte-foto" className="text-sm font-medium">Foto del corte</label>
            <input
              ref={inputFoto}
              id="corte-foto"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => setFoto(e.target.files?.[0] ?? null)}
              aria-invalid={!!errores.foto}
              aria-describedby={errores.foto ? "corte-foto-err" : undefined}
              disabled={enviando}
              className="block min-h-11 w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-muted file:px-4 file:text-sm file:font-medium"
            />
            {errores.foto && <p id="corte-foto-err" className="text-sm text-destructive">{errores.foto}</p>}
          </div>
          <Button type="submit" className="min-h-11 w-full" disabled={enviando}>{enviando ? "Enviando…" : "Enviar corte"}</Button>
        </>
      )}
    </form>
  );
}
