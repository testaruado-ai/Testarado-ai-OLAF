"use client";

import { useState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { addToOrder } from "./orden";
import type { Area, Item, Product } from "./types";

const field = "h-11 text-base";

/** Agrega al pedido un producto del catalogo del area, o crea uno nuevo en una seccion. Solo dueño y jefes. */
export function AddItem({
  restaurantId,
  getOrderId,
  area,
  catalog,
  items,
  onAdded,
  onExisting,
  onProductCreated,
}: {
  restaurantId: string;
  getOrderId: () => Promise<string | null>;
  area: Area;
  catalog: Product[];
  items: Item[];
  onAdded: (item: Item) => void;
  onExisting: (itemId: string) => void;
  onProductCreated: (p: Product) => void;
}) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Product | null>(null);
  const [name, setName] = useState("");
  const [section, setSection] = useState("");
  const [qty, setQty] = useState("1");
  const [unit, setUnit] = useState("");
  const [busy, setBusy] = useState(false);

  const sections = [...new Set(catalog.map((p) => p.section).filter((s): s is string => !!s))].sort((a, b) => a.localeCompare(b, "es"));
  const term = q.trim().toLocaleLowerCase("es");
  const matches = term ? catalog.filter((p) => p.name.toLocaleLowerCase("es").includes(term)).slice(0, 8) : [];
  const amount = Number(qty.replace(",", "."));
  const ready = amount > 0 && (creating ? name.trim() && section : picked);

  const reset = () => {
    setCreating(false);
    setQ("");
    setPicked(null);
    setName("");
    setSection("");
    setQty("1");
    setUnit("");
  };

  async function submit() {
    if (!ready) return;
    const supabase = createClient();
    let product = picked;
    if (product) {
      const existing = items.find((i) => i.product_id === product!.id);
      if (existing) {
        setOpen(false);
        reset();
        onExisting(existing.id);
        return;
      }
    }
    setBusy(true);
    if (creating) {
      const { data, error } = await supabase
        .from("products")
        .insert({
          restaurant_id: restaurantId,
          area,
          section,
          name: name.trim(),
          unit: unit.trim(),
          sort: Math.max(0, ...catalog.map((p) => p.sort)) + 1,
        })
        .select("id, area, section, name, unit, sort, supplier_id")
        .single();
      if (error || !data) {
        setBusy(false);
        toast.error("No se pudo crear el producto. Intenta de nuevo.");
        return;
      }
      product = data as Product;
      onProductCreated(product);
    }
    const orderId = await getOrderId();
    if (!orderId) {
      setBusy(false);
      toast.error("No se pudo agregar. Intenta de nuevo.");
      return;
    }
    // Relee el pedido en la base: evita duplicar lo que otra persona ya agrego.
    const added = await addToOrder(supabase, restaurantId, orderId, [
      { product_id: product!.id, qty: amount, unit: unit.trim() || product!.unit, status: "pendiente", from_week: null },
    ]);
    if (added && !added.length) {
      const { data: row } = await supabase.from("order_items").select("id").eq("order_id", orderId).eq("product_id", product!.id).limit(1).maybeSingle();
      setBusy(false);
      setOpen(false);
      reset();
      if (row) onExisting(row.id);
      else toast("Ya estaba en el pedido");
      return;
    }
    setBusy(false);
    if (!added) {
      toast.error("No se pudo agregar. Intenta de nuevo.");
      return;
    }
    onAdded(added[0]);
    toast("Agregado al pedido");
    setOpen(false);
    reset();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) reset(); }}>
      <DialogTrigger render={<Button className="min-h-11" />}>
        <Plus strokeWidth={1.75} aria-hidden />
        Agregar
      </DialogTrigger>
      <DialogContent className="glass max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Agregar al pedido</DialogTitle>
          <DialogDescription>{creating ? "Producto nuevo en el catálogo." : "Busca en el catálogo del área."}</DialogDescription>
        </DialogHeader>

        {creating ? (
          <>
            <label className="grid gap-1 text-sm">
              Nombre
              <Input className={field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
            </label>
            <div className="grid gap-1 text-sm">
              <span id="nuevo-seccion">Sección</span>
              <Select value={section || null} onValueChange={(v) => setSection(String(v ?? ""))}>
                {/* data-[size=default]: la variante trae h-8 y le gana a h-11 */}
                <SelectTrigger className="w-full bg-white text-base data-[size=default]:h-11" aria-labelledby="nuevo-seccion">
                  <SelectValue placeholder="Elige una sección" />
                </SelectTrigger>
                <SelectContent>
                  {sections.map((s) => <SelectItem key={s} value={s} className="min-h-11 text-base">{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </>
        ) : (
          <>
            <label className="grid gap-1 text-sm">
              Producto
              <Input
                className={field}
                value={picked ? picked.name : q}
                onChange={(e) => { setPicked(null); setQ(e.target.value); }}
                placeholder="Escribe para buscar"
                autoComplete="off"
              />
            </label>
            {!picked && matches.length > 0 && (
              <ul className="surface overflow-hidden">
                {matches.map((p) => (
                  <li key={p.id} className="border-b border-border last:border-b-0">
                    <button
                      type="button"
                      className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left active:bg-muted"
                      onClick={() => { setPicked(p); setUnit(p.unit); }}
                    >
                      <span>{p.name}</span>
                      <span className="text-xs text-muted-foreground">{p.section}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!picked && term && matches.length === 0 && <p className="text-sm text-muted-foreground">Sin resultados.</p>}
          </>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1 text-sm">
            Cantidad
            <Input className={field} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
          </label>
          <label className="grid gap-1 text-sm">
            Unidad
            <Input className={field} value={unit} onChange={(e) => setUnit(e.target.value)} autoComplete="off" />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="ghost" className="min-h-11" onClick={() => { reset(); setCreating(!creating); }}>
            {creating ? "Buscar en el catálogo" : "Producto nuevo"}
          </Button>
          <Button className="min-h-11" disabled={!ready || busy} onClick={submit}>
            {busy && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
            Agregar al pedido
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
