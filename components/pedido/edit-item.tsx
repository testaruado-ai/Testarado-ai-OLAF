"use client";

import { useRef, useState } from "react";
import { LoaderCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { edicion } from "./orden";
import type { Item } from "./types";

type Props = {
  item: Item | null;
  /** La X, Esc o tocar afuera. Después de guardar o quitar cierra el tablero, por id: una respuesta lenta no cierra el diálogo de otro renglón. */
  onClose: () => void;
  onSaved: (id: string, cambio: Pick<Item, "qty" | "unit" | "updated_at">) => void;
  onRemoved: (id: string) => void;
};

/** Corrige la cantidad o la unidad de un renglón ya guardado, o lo quita del pedido. Solo dueño y jefes del área (la base lo vuelve a revisar). */
export function EditItem({ item, ...rest }: Props) {
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && rest.onClose()}>
      {/* El foco va a la ventana y no a Cantidad: sin DialogTrigger, Base UI no sabe que se abrió con el dedo y en el celular el teclado saldría solo, encima de los botones. */}
      <DialogContent ref={popup} initialFocus={popup} className="glass sm:max-w-sm">
        {item && <Form key={item.id} item={item} {...rest} />}
      </DialogContent>
    </Dialog>
  );
}

function Form({ item, onClose, onSaved, onRemoved }: Props & { item: Item }) {
  // Lo que había al abrir. El renglón puede cambiar en vivo con el diálogo abierto: solo se manda lo que esta persona tocó.
  const [inicial] = useState({ qty: item.qty, unit: item.unit });
  const [cantidad, setCantidad] = useState(String(inicial.qty));
  const [unidad, setUnidad] = useState(inicial.unit);
  const [confirma, setConfirma] = useState(false);
  const [busy, setBusy] = useState(false);
  const e = edicion(cantidad, unidad);

  /**
   * La base no cambió nada y no dio error: o alguien ya quitó el renglón desde otro dispositivo (ese borrado no llega
   * en vivo, solo al volver a la app), o la base no dejó (RLS no da error). Si ya no existe, se quita de la lista.
   */
  async function yaNoEsta() {
    const { data, error } = await createClient().from("order_items").select("id").eq("id", item.id).maybeSingle();
    if (error || data) return false;
    onRemoved(item.id);
    toast("Ese producto ya no estaba en el pedido.");
    return true;
  }

  async function guardar() {
    if (!e || busy) return;
    const cambio = { ...(e.qty !== inicial.qty && { qty: e.qty }), ...(e.unit !== inicial.unit && { unit: e.unit }) };
    if (!Object.keys(cambio).length) return onClose();
    setBusy(true);
    const { data, error } = await createClient().from("order_items").update(cambio).eq("id", item.id).select("qty, unit, updated_at");
    if (error || !data.length) {
      if (error || !(await yaNoEsta())) toast.error("No se pudo guardar. Intenta de nuevo.");
      return void setBusy(false);
    }
    setBusy(false);
    onSaved(item.id, { qty: Number(data[0].qty), unit: data[0].unit ?? item.unit, updated_at: data[0].updated_at });
    toast("Cambio guardado");
  }

  async function quitar() {
    if (busy) return;
    setBusy(true);
    const { data, error } = await createClient().from("order_items").delete().eq("id", item.id).select("id");
    if (error || !data.length) {
      if (error || !(await yaNoEsta())) toast.error("No se pudo quitar. Intenta de nuevo.");
      return void setBusy(false);
    }
    setBusy(false);
    onRemoved(item.id);
    toast("Quitado del pedido");
  }

  const girando = busy && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />;
  return (
    <>
      <DialogHeader>
        <DialogTitle>{item.name}</DialogTitle>
        <DialogDescription>Corrige la cantidad o la unidad, o quítalo del pedido.</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-sm">
          Cantidad
          <Input className="h-11 text-base" inputMode="decimal" value={cantidad} onChange={(ev) => setCantidad(ev.target.value)} onFocus={(ev) => ev.currentTarget.select()} aria-invalid={!e} autoComplete="off" />
        </label>
        <label className="grid gap-1 text-sm">
          Unidad
          <Input className="h-11 text-base" value={unidad} maxLength={30} onChange={(ev) => setUnidad(ev.target.value)} aria-invalid={!e} autoComplete="off" />
        </label>
      </div>
      {!e && (
        <p role="alert" className="text-sm text-destructive">
          Escribe una cantidad mayor que 0 con hasta 2 decimales, por ejemplo 2 o 1.5, y la unidad.
        </p>
      )}
      {confirma ? (
        <div role="alert" className="surface grid gap-3 p-3">
          <p className="text-sm font-medium">¿Quitar {item.name} del pedido?</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => setConfirma(false)}>
              No
            </Button>
            <Button variant="destructive" className="min-h-11" disabled={busy} onClick={quitar}>
              {girando}
              Sí, quitar
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" className="min-h-11 text-destructive" disabled={busy} onClick={() => setConfirma(true)}>
            <Trash2 strokeWidth={1.75} aria-hidden />
            Quitar del pedido
          </Button>
          <Button className="min-h-11" disabled={!e || busy} onClick={guardar}>
            {girando}
            Guardar
          </Button>
        </div>
      )}
    </>
  );
}
