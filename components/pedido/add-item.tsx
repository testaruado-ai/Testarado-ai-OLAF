"use client";

import { useState } from "react";
import { List, ListPlus, LoaderCircle, Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { addToOrder } from "./orden";
import { SeccionIcono } from "./seccion-icono";
import type { Area, Item, Product } from "./types";

const field = "h-11 text-base";
// data-[size=default]: la variante trae h-8 y le gana a h-11
const trigger = "w-full bg-white text-base data-[size=default]:h-11";
const OTRA = "__otra";
const EDITAR = "__editar";
type Unit = { id: string; name: string };

/** Mensaje en español para un error al guardar una unidad (23505: repetida; 23514: vacía o larga). */
function errorUnidad(code?: string) {
  if (code === "23505") return "Esa unidad ya está en la lista.";
  if (code === "23514") return "Escribe de 1 a 30 letras.";
  return "No se pudo guardar. Intenta de nuevo.";
}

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
  // Unidades: lista del restaurante (tabla units), modo a mano y editor dentro del diálogo.
  const [units, setUnits] = useState<Unit[]>([]);
  const [manual, setManual] = useState(false);
  const [editUnits, setEditUnits] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [nueva, setNueva] = useState("");

  // Primero las más usadas en el catálogo del área; la del producto elegido sale aunque no esté en la lista.
  const uso = new Map<string, number>();
  for (const p of catalog) uso.set(p.unit, (uso.get(p.unit) ?? 0) + 1);
  const unitOptions = [...units]
    .sort((a, b) => (uso.get(b.name) ?? 0) - (uso.get(a.name) ?? 0) || a.name.localeCompare(b.name, "es"))
    .map((u) => u.name);
  if (unit && !unitOptions.includes(unit)) unitOptions.unshift(unit);

  async function loadUnits() {
    const { data, error } = await createClient().from("units").select("id, name").eq("restaurant_id", restaurantId);
    if (error || !data) return void toast.error("No se pudo cargar la lista de unidades.");
    setUnits(data);
  }

  // busy también frena el Enter repetido (el botón ya queda deshabilitado).
  async function addUnit() {
    const n = nueva.trim();
    if (!n || busy) return;
    setBusy(true);
    const { data, error } = await createClient().from("units").insert({ restaurant_id: restaurantId, name: n }).select("id, name").single();
    setBusy(false);
    if (error || !data) return void toast.error(errorUnidad(error?.code));
    setUnits((prev) => [...prev, data]);
    setNueva("");
  }

  async function renameUnit(u: Unit) {
    const n = draft.trim();
    if (busy) return;
    if (!n || n === u.name) return void setRenaming(null);
    setBusy(true);
    const { data, error } = await createClient().from("units").update({ name: n }).eq("id", u.id).select("id, name").single();
    setBusy(false);
    if (error || !data) return void toast.error(errorUnidad(error?.code));
    setUnits((prev) => prev.map((x) => (x.id === data.id ? data : x)));
    if (unit === u.name) setUnit(data.name);
    setRenaming(null);
  }

  async function removeUnit(u: Unit) {
    if (busy) return;
    setBusy(true);
    const { data, error } = await createClient().from("units").delete().eq("id", u.id).select("id");
    setBusy(false);
    // RLS no da error cuando no deja borrar: se revisa que si se borro.
    if (error || !data?.length) return void toast.error("No se pudo borrar. Intenta de nuevo.");
    setUnits((prev) => prev.filter((x) => x.id !== u.id));
  }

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
    setManual(false);
    setEditUnits(false);
    setRenaming(null);
    setNueva("");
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
      // Ya existe en el catálogo: si lo que sigue falla, el reintento lo agrega al pedido sin crearlo otra vez.
      setPicked(product);
      setCreating(false);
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
    <Dialog
      open={open}
      onOpenChange={(o) => {
        // En "Unidades", la X, Esc o tocar afuera regresan al formulario; no cierran todo (pedido de Alex).
        if (!o && editUnits) {
          setEditUnits(false);
          setRenaming(null);
          return;
        }
        setOpen(o);
        if (o) void loadUnits();
        else reset();
      }}
    >
      <DialogTrigger render={<Button className="min-h-11" />}>
        <Plus strokeWidth={1.75} aria-hidden />
        Agregar
      </DialogTrigger>
      <DialogContent className="glass max-h-[85dvh] overflow-y-auto sm:max-w-md">
        {editUnits ? (
          <>
            <DialogHeader>
              <DialogTitle>Unidades</DialogTitle>
              <DialogDescription>Las que salen en la lista. Los productos que ya usan una no cambian.</DialogDescription>
            </DialogHeader>
            <ul className="surface max-h-[45dvh] overflow-y-auto">
              {[...units].sort((a, b) => a.name.localeCompare(b.name, "es")).map((u) => (
                <li key={u.id} className="flex min-h-14 items-center gap-2 border-b border-border px-3 py-1.5 last:border-b-0">
                  {renaming === u.id ? (
                    <>
                      <Input
                        className={`${field} min-w-0 flex-1`}
                        value={draft}
                        maxLength={30}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && renameUnit(u)}
                        aria-label={`Nuevo nombre de ${u.name}`}
                        autoFocus
                        autoComplete="off"
                      />
                      <Button className="min-h-11" disabled={!draft.trim() || busy} onClick={() => renameUnit(u)}>
                        Guardar
                      </Button>
                      <Button variant="ghost" className="size-11" aria-label="Cancelar" onClick={() => setRenaming(null)}>
                        <X strokeWidth={1.75} aria-hidden />
                      </Button>
                    </>
                  ) : (
                    <>
                      <span className="min-w-0 flex-1 text-base [overflow-wrap:anywhere]">{u.name}</span>
                      <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => { setRenaming(u.id); setDraft(u.name); }}>
                        Cambiar
                      </Button>
                      <Button variant="destructive" className="min-h-11" disabled={busy} onClick={() => removeUnit(u)}>
                        Borrar
                      </Button>
                    </>
                  )}
                </li>
              ))}
              {!units.length && <li className="p-3 text-center text-sm text-muted-foreground">Todavía no hay unidades.</li>}
            </ul>
            <div className="flex gap-2">
              <Input
                className={`${field} min-w-0 flex-1`}
                value={nueva}
                maxLength={30}
                onChange={(e) => setNueva(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addUnit()}
                placeholder="Unidad nueva"
                aria-label="Unidad nueva"
                autoComplete="off"
              />
              <Button variant="outline" className="min-h-11" disabled={!nueva.trim() || busy} onClick={addUnit}>
                <Plus strokeWidth={1.75} aria-hidden />
                Agregar
              </Button>
            </div>
            <Button className="min-h-11" onClick={() => { setEditUnits(false); setRenaming(null); }}>
              Listo
            </Button>
          </>
        ) : (
        <>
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
                      className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left active:bg-muted"
                      onClick={() => { setPicked(p); setUnit(p.unit); setManual(false); }}
                    >
                      <span className="min-w-0 flex-1">{p.name}</span>
                      {p.section && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-cream/70 px-2 py-0.5 text-xs text-brand">
                          <SeccionIcono section={p.section} className="size-3.5" />
                          {p.section}
                        </span>
                      )}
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
          <div className="grid gap-1 text-sm">
            <span id="unidad-label">Unidad</span>
            {manual ? (
              <div className="flex gap-1">
                <Input
                  className={`${field} min-w-0 flex-1`}
                  value={unit}
                  maxLength={30}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="Escríbela"
                  aria-labelledby="unidad-label"
                  autoFocus
                  autoComplete="off"
                />
                <Button variant="ghost" className="size-11" aria-label="Elegir de la lista" onClick={() => { setManual(false); setUnit(picked?.unit ?? ""); }}>
                  <List strokeWidth={1.75} aria-hidden />
                </Button>
              </div>
            ) : (
              <Select
                value={unit || null}
                onValueChange={(v) => {
                  const s = String(v ?? "");
                  if (s === OTRA) {
                    setManual(true);
                    setUnit("");
                  } else if (s === EDITAR) setEditUnits(true);
                  else setUnit(s);
                }}
              >
                <SelectTrigger className={trigger} aria-labelledby="unidad-label">
                  <SelectValue placeholder="Elige" />
                </SelectTrigger>
                <SelectContent>
                  {/* Arriba: con 16 unidades, al final no se veían sin bajar. */}
                  <SelectItem value={OTRA} className="min-h-11 text-base text-muted-foreground">
                    <Pencil strokeWidth={1.75} aria-hidden />
                    Escribir otra…
                  </SelectItem>
                  <SelectItem value={EDITAR} className="min-h-11 border-b border-border text-base text-muted-foreground">
                    <ListPlus strokeWidth={1.75} aria-hidden />
                    Editar unidades…
                  </SelectItem>
                  {unitOptions.map((n) => (
                    <SelectItem key={n} value={n} className="min-h-11 text-base">
                      {n}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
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
        </>
        )}
      </DialogContent>
    </Dialog>
  );
}
