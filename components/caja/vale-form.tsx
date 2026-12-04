"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { diasPermitidos, montoValido } from "@/lib/caja";
import { createClient } from "@/lib/supabase/client";
import { borrarFotoCaja, diaCorto, FOTO_FALLA, subirFotoCaja } from "./foto-caja";

/** Categoría con la que entra una factura de licor en los gastos del dueño (una de las de Ajustes). */
export const CATEGORIA_FACTURA = "Proveedores de barra";
// El mismo formulario sirve para el vale de tarjeta (jefe de sala, en Caja) y para la factura de licor (barra, en Barra).
const TEXTO = {
  vale: {
    titulo: "Vale de tarjeta", concepto: "Concepto", foto: "Foto del vale", boton: "Agregar vale",
    ok: "Vale guardado.", faltaConcepto: "Escribe el concepto.", faltaFoto: "Agrega la foto del vale.", noGuarda: "No se pudo guardar el vale. Intenta de nuevo.",
  },
  factura: {
    titulo: "", // va dentro de un diálogo que ya trae el título
    concepto: "Proveedor", foto: "Foto de la factura", boton: "Subir factura",
    ok: "Factura guardada. Andrés la ve en Caja.", faltaConcepto: "Escribe el proveedor.", faltaFoto: "Agrega la foto de la factura.", noGuarda: "No se pudo guardar la factura. Intenta de nuevo.",
  },
} as const;
const FOTO = "block min-h-11 w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-muted file:px-4 file:text-sm file:font-medium";

export function ValeForm({
  restaurantId,
  hoy,
  tipo = "vale",
  onGuardado,
}: {
  restaurantId: string;
  hoy: string;
  tipo?: keyof typeof TEXTO;
  onGuardado: () => void;
}) {
  const t = TEXTO[tipo];
  const [day, setDay] = useState(hoy);
  const [monto, setMonto] = useState("");
  const [concepto, setConcepto] = useState("");
  const [foto, setFoto] = useState<File | null>(null);
  const [errores, setErrores] = useState<{ monto?: string; concepto?: string; foto?: string }>({});
  const [enviando, setEnviando] = useState(false);
  const lock = useRef(false);
  const inputFoto = useRef<HTMLInputElement>(null);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (lock.current) return;
    const err: typeof errores = {};
    const m = monto.trim();
    if (!montoValido(m) || Number(m) <= 0) err.monto = "Escribe el monto sin comas, mayor que 0, por ejemplo 350 o 350.50.";
    if (!concepto.trim()) err.concepto = t.faltaConcepto;
    if (!foto) err.foto = t.faltaFoto;
    setErrores(err);
    if (Object.keys(err).length || !foto) return;

    lock.current = true;
    setEnviando(true);
    let path: string | null = null;
    try {
      try {
        path = await subirFotoCaja(foto, restaurantId, "gastos", day);
      } catch {
        return void toast.error(FOTO_FALLA);
      }
      const { error } = await createClient().from("gastos").insert({
        restaurant_id: restaurantId,
        day,
        monto: Number(m),
        concepto: concepto.trim(),
        ...(tipo === "factura" ? { origen: "factura", categoria: CATEGORIA_FACTURA } : { origen: "tarjeta" }),
        foto: path,
      });
      if (error) {
        if (error.code) borrarFotoCaja(path); // sin code (red) el vale pudo guardarse: la foto se queda
        return void toast.error(t.noGuarda);
      }
      toast.success(t.ok);
      setMonto("");
      setConcepto("");
      setFoto(null);
      if (inputFoto.current) inputFoto.current.value = "";
      onGuardado();
    } catch {
      if (path) borrarFotoCaja(path);
      toast.error(t.noGuarda);
    } finally {
      lock.current = false;
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="surface space-y-4 p-4" noValidate>
      {t.titulo && <h2 className="text-base font-semibold">{t.titulo}</h2>}
      <div className="space-y-1.5">
        <span id="vale-dia" className="text-sm font-medium">Día</span>
        <Select value={day} onValueChange={(v) => setDay(String(v))} disabled={enviando}>
          <SelectTrigger className="min-h-11 w-full" aria-labelledby="vale-dia">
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
        <label htmlFor="vale-monto" className="text-sm font-medium">Monto</label>
        <Input id="vale-monto" className="min-h-11" inputMode="decimal" placeholder="0" value={monto} onChange={(e) => setMonto(e.target.value)} aria-invalid={!!errores.monto} aria-describedby={errores.monto ? "vale-monto-err" : undefined} disabled={enviando} />
        {errores.monto && <p id="vale-monto-err" className="text-sm text-destructive">{errores.monto}</p>}
      </div>
      <div className="space-y-1.5">
        <label htmlFor="vale-concepto" className="text-sm font-medium">{t.concepto}</label>
        <Input id="vale-concepto" className="min-h-11" maxLength={80} value={concepto} onChange={(e) => setConcepto(e.target.value)} aria-invalid={!!errores.concepto} aria-describedby={errores.concepto ? "vale-concepto-err" : undefined} disabled={enviando} />
        {errores.concepto && <p id="vale-concepto-err" className="text-sm text-destructive">{errores.concepto}</p>}
      </div>
      <div className="space-y-1.5">
        <label htmlFor="vale-foto" className="text-sm font-medium">{t.foto}</label>
        <input ref={inputFoto} id="vale-foto" type="file" accept="image/*" capture="environment" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} aria-invalid={!!errores.foto} aria-describedby={errores.foto ? "vale-foto-err" : undefined} disabled={enviando} className={FOTO} />
        {errores.foto && <p id="vale-foto-err" className="text-sm text-destructive">{errores.foto}</p>}
      </div>
      <Button type="submit" className="min-h-11 w-full" disabled={enviando}>{enviando ? "Guardando…" : t.boton}</Button>
    </form>
  );
}
