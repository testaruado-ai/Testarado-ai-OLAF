"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { round2 } from "@/lib/reglas/dinero";
import { createClient } from "@/lib/supabase/client";
import { COLORS } from "./order-text";
import type { Wine } from "./types";
import { proveedorComun, validarPrecios, validarVino, type PreciosForm, type VinoForm } from "./vino";

const field = "h-11 text-base";
// data-[size=default]: la variante trae h-8 y le gana a h-11
const trigger = "w-full bg-white text-base data-[size=default]:h-11";
const FALLO = "No se pudo guardar. Intenta de nuevo.";
const SIN_TIPO = "sin-tipo";
// COLORS está en plural (filtros): aquí van en singular.
const TIPOS: Record<string, string> = { blanco: "Blanco", rosado: "Rosado", tinto: "Tinto", espumoso: "Espumoso", naranja: "Naranja" };

const vacio: VinoForm = { color: "", name: "", winery: "", grape: "" };
const deVino = (w: Wine): VinoForm => ({ color: w.color ?? "", name: w.name, winery: w.winery ?? "", grape: w.grape ?? "" });
// A 2 decimales: un costo leído de factura con más decimales no debe trabar el guardado.
const txt = (n: number | null | undefined) => (n == null ? "" : String(round2(n)));
const preciosDe = (w: Wine | null): PreciosForm => ({ cost: txt(w?.cost), price: txt(w?.bottle_price_override), glass: txt(w?.glass_price) });

type Proveedor = { id: string; name: string };

/** `isOwner`: los precios de carta y por copa son solo del dueño; el costo, de quien puede editar. */
type Props = { restaurantId: string; wine: Wine | null; wines: Wine[]; proveedores: Proveedor[]; isOwner: boolean; onOpenChange: (o: boolean) => void };

export function VinoDialog({ open, ...props }: Props & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={props.onOpenChange}>
      <DialogContent className="glass max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <Cuerpo key={props.wine?.id ?? "nuevo"} {...props} />
      </DialogContent>
    </Dialog>
  );
}

// Se monta al abrir el diálogo y se desmonta al cerrarlo: el formulario siempre arranca limpio.
function Cuerpo({ restaurantId, wine, wines, proveedores, isOwner, onOpenChange }: Props) {
  const router = useRouter();
  const [form, setForm] = useState<VinoForm>(() => (wine ? deVino(wine) : vacio));
  // Sin proveedor el vino no sale en "Pedido a proveedor" (17 dic: 16 vinos quedaron fuera). Por defecto, el de los demás vinos.
  const [proveedor, setProveedor] = useState(() => wine?.supplier_id ?? proveedorComun(wines, proveedores));
  const [precios, setPrecios] = useState<PreciosForm>(() => preciosDe(wine));
  const setPrecio = (k: keyof PreciosForm) => (v: string) => setPrecios((p) => ({ ...p, [k]: v }));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const set = (k: keyof VinoForm) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  /** Corre una escritura; RLS que niega devuelve 0 filas sin error, y eso también es fallo. */
  async function run(
    write: () => PromiseLike<{ data: unknown[] | null; error: { code?: string } | null }>,
    ok: () => void,
    fail?: (e: { code?: string }) => boolean,
  ) {
    setBusy(true);
    const { data, error } = await write();
    setBusy(false);
    if (error && fail?.(error)) return;
    if (error || !data?.length) return void toast.error(FALLO);
    ok();
    onOpenChange(false);
    router.refresh();
  }

  async function guardar() {
    const v = validarVino(form, wines.filter((w) => w.id !== wine?.id));
    if (!v.ok) return setError(v.error);
    const p = validarPrecios(precios);
    if (!p.ok) return setError(p.error);
    setError("");
    // En edición solo va el monto que se tocó: una pestaña abierta desde antes no regresa un costo o precio viejo.
    // El jefe de barra nunca manda los precios: son del dueño.
    const ini = preciosDe(wine);
    const toco = (k: keyof PreciosForm) => !wine || precios[k].trim() !== ini[k];
    const datos = {
      ...v.value,
      ...(proveedor !== (wine?.supplier_id ?? "") && { supplier_id: proveedor || null }),
      ...(toco("cost") && { cost: p.value.cost }),
      ...(isOwner && toco("price") && { bottle_price_override: p.value.bottle_price_override }),
      ...(isOwner && toco("glass") && { glass_price: p.value.glass_price }),
    };
    const tabla = () => createClient().from("wines");
    if (wine) return run(() => tabla().update(datos).eq("id", wine.id).select("id"), () => toast.success("Vino guardado"));
    return run(
      () => tabla().insert({ restaurant_id: restaurantId, ...datos, on_list: false }).select("id"),
      () => toast.success("Vino agregado, fuera de carta"),
    );
  }

  async function quitar() {
    if (!wine) return;
    const copia = { ...wine, restaurant_id: restaurantId };
    await run(
      () => createClient().from("wines").delete().eq("id", wine.id).select("id"),
      () =>
        toast("Vino quitado", {
          description: wine.name,
          duration: 6000,
          action: {
            label: "Deshacer",
            onClick: async () => {
              const { data, error } = await createClient().from("wines").insert(copia).select("id");
              if (error || !data?.length) return void toast.error(FALLO);
              router.refresh();
            },
          },
        }),
      (e) => {
        if (e.code !== "23503") return false;
        toast.error("Este vino ya tiene pedidos: no se puede quitar. Déjalo fuera de carta.");
        setConfirming(false);
        return true;
      },
    );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{wine ? "Editar vino" : "Agregar vino"}</DialogTitle>
        <DialogDescription>{wine ? "Cambia los datos de este vino." : "Vino nuevo: queda fuera de carta hasta que lo actives."}</DialogDescription>
      </DialogHeader>
      {confirming ? (
        <>
          <p className="text-base">¿Quitar {wine?.name}?</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => setConfirming(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" className="min-h-11" disabled={busy} onClick={quitar}>
              {busy && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
              Sí, quitar
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-1 text-sm">
            <span id="vino-tipo">Tipo</span>
            <Select value={form.color || SIN_TIPO} onValueChange={(v) => set("color")(v === SIN_TIPO ? "" : String(v ?? ""))}>
              <SelectTrigger className={trigger} aria-labelledby="vino-tipo">
                <SelectValue placeholder="Sin tipo">{(v: string) => (v === SIN_TIPO ? "Sin tipo" : (TIPOS[v] ?? v))}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SIN_TIPO} className="min-h-11 text-base">Sin tipo</SelectItem>
                {COLORS.map((c) => <SelectItem key={c.key} value={c.key} className="min-h-11 text-base">{TIPOS[c.key]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <label className="grid gap-1 text-sm">
            Nombre
            <Input className={field} value={form.name} onChange={(e) => set("name")(e.target.value)} autoComplete="off" />
          </label>
          <label className="grid gap-1 text-sm">
            Bodega
            <Input className={field} value={form.winery} onChange={(e) => set("winery")(e.target.value)} autoComplete="off" />
          </label>
          <label className="grid gap-1 text-sm">
            Uva
            <Input className={field} value={form.grape} onChange={(e) => set("grape")(e.target.value)} autoComplete="off" />
          </label>
          {proveedores.length > 0 && (
            <div className="grid gap-1 text-sm">
              <span id="vino-proveedor-dialogo">Proveedor</span>
              <Select value={proveedor} onValueChange={(v) => setProveedor(String(v ?? ""))}>
                <SelectTrigger className={trigger} aria-labelledby="vino-proveedor-dialogo">
                  <SelectValue placeholder="Sin proveedor">{(v: string) => proveedores.find((p) => p.id === v)?.name ?? "Sin proveedor"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {proveedores.map((p) => <SelectItem key={p.id} value={p.id} className="min-h-11 text-base">{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <label className="grid gap-1 text-sm">
            Costo por botella
            <Input className={field} inputMode="decimal" placeholder="Sin costo" value={precios.cost} onChange={(e) => setPrecio("cost")(e.target.value)} autoComplete="off" />
            {/* wine-order.tsx solo lista vinos con tipo y costo: sin esto el vino "desaparece" del pedido. */}
            {(!form.color || !precios.cost.trim()) && (
              <span className="text-xs text-muted-foreground">Sin tipo y costo no sale en Pedido a proveedor.</span>
            )}
          </label>
          {isOwner && (
            <>
              <label className="grid gap-1 text-sm">
                Precio de carta
                <Input className={field} inputMode="decimal" placeholder="El sugerido" value={precios.price} onChange={(e) => setPrecio("price")(e.target.value)} autoComplete="off" />
                <span className="text-xs text-muted-foreground">Vacío: se usa el sugerido por el costo.</span>
              </label>
              <label className="grid gap-1 text-sm">
                Precio por copa
                <Input className={field} inputMode="decimal" placeholder="Sin precio por copa" value={precios.glass} onChange={(e) => setPrecio("glass")(e.target.value)} autoComplete="off" />
              </label>
            </>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Con precio de carta o por copa solo lo quita el dueño: desde 0056 la base no deja al jefe de barra poner precios,
                así que su "Deshacer" no podría regresar el vino. */}
            {wine && (isOwner || (wine.bottle_price_override == null && wine.glass_price == null)) ? (
              <Button variant="destructive" className="min-h-11" disabled={busy} onClick={() => setConfirming(true)}>
                <Trash2 strokeWidth={1.75} aria-hidden />
                Quitar vino
              </Button>
            ) : wine ? (
              // Sin esto el botón solo desaparecía y parecía un fallo (Cristian, 4 dic: "ya no me deja quitar vinos").
              <p className="max-w-56 text-xs text-muted-foreground">Tiene precio de carta o por copa: solo el dueño lo puede quitar.</p>
            ) : <span />}
            <div className="ml-auto flex gap-2">
              <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button className="min-h-11" disabled={busy} onClick={guardar}>
                {busy && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
                Guardar
              </Button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

export function AgregarVino({ restaurantId, wines, proveedores, isOwner }: { restaurantId: string; wines: Wine[]; proveedores: Proveedor[]; isOwner: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" className="min-h-11" onClick={() => setOpen(true)}>
        <Plus strokeWidth={1.75} aria-hidden />
        Agregar vino
      </Button>
      <VinoDialog restaurantId={restaurantId} wine={null} wines={wines} proveedores={proveedores} isOwner={isOwner} open={open} onOpenChange={setOpen} />
    </>
  );
}
