"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import type { BarProduct } from "./board";
import { validarProducto, type ProductoForm } from "./producto";

const field = "h-11 text-base";
// data-[size=default]: la variante trae h-8 y le gana a h-11
const trigger = "w-full bg-white text-base data-[size=default]:h-11";
const FALLO = "No se pudo guardar. Intenta de nuevo.";

const vacio: ProductoForm = { name: "", section: "", unit: "bt", min: "", max: "" };
const deProducto = (p: BarProduct): ProductoForm => ({
  name: p.name,
  section: p.section,
  unit: p.unit,
  min: p.min_qty === null ? "" : String(p.min_qty),
  max: p.max_qty === null ? "" : String(p.max_qty),
});
/** Para .ilike: \, % y _ se buscan tal cual. */
const likeLiteral = (s: string) => s.replace(/[\\%_]/g, "\\$&");

type Props = { restaurantId: string; sections: string[]; product: BarProduct | null; names: string[]; nextSort: number; onOpenChange: (o: boolean) => void };

export function ProductoDialog({ open, ...props }: Props & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={props.onOpenChange}>
      <DialogContent className="glass max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <Cuerpo key={props.product?.id ?? "nuevo"} {...props} />
      </DialogContent>
    </Dialog>
  );
}

// Se monta al abrir el diálogo y se desmonta al cerrarlo: el formulario siempre arranca limpio.
function Cuerpo({ restaurantId, sections, product, names, nextSort, onOpenChange }: Props) {
  const router = useRouter();
  const [form, setForm] = useState<ProductoForm>(() => (product ? deProducto(product) : vacio));
  const [units, setUnits] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // Unidades de la base al abrir.
  useEffect(() => {
    let vivo = true;
    void (async () => {
      const { data, error } = await createClient().from("units").select("id, name").eq("restaurant_id", restaurantId);
      if (!vivo) return;
      if (error || !data) return void toast.error("No se pudo cargar la lista de unidades.");
      setUnits(data.map((u) => u.name).sort((a, b) => a.localeCompare(b, "es")));
    })();
    return () => {
      vivo = false;
    };
  }, [restaurantId]);

  const unitOptions = form.unit && !units.includes(form.unit) ? [form.unit, ...units] : units;
  const sectionOptions = form.section && !sections.includes(form.section) ? [form.section, ...sections] : sections;
  const set = (k: keyof ProductoForm) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  /** Corre una escritura; RLS que niega devuelve 0 filas sin error, y eso también es fallo. */
  async function run(write: () => PromiseLike<{ data: unknown[] | null; error: unknown }>, ok: () => void) {
    setBusy(true);
    const { data, error } = await write();
    setBusy(false);
    if (error || !data?.length) return void toast.error(FALLO);
    ok();
    onOpenChange(false);
    router.refresh();
  }

  async function guardar() {
    const v = validarProducto(form, names);
    if (!v.ok) return setError(v.error);
    setError("");
    const supabase = createClient();
    const products = () => supabase.from("products");
    if (product) return run(() => products().update(v.value).eq("id", product.id).select("id"), () => toast.success("Producto guardado"));
    setBusy(true);
    // Un producto quitado con el mismo nombre se vuelve a mostrar en vez de duplicarse.
    const { data: oculto, error: e1 } = await products()
      .select("id, section")
      .eq("restaurant_id", restaurantId)
      .eq("area", "barra")
      .eq("active", false)
      .ilike("name", likeLiteral(v.value.name))
      .limit(1);
    if (e1) {
      setBusy(false);
      return void toast.error(FALLO);
    }
    if (oculto?.length && /^vino/i.test((oculto[0].section ?? "").trim())) {
      setBusy(false);
      return setError("Ese es un vino: se cuenta en Vinos.");
    }
    if (oculto?.length)
      return run(() => products().update({ ...v.value, active: true }).eq("id", oculto[0].id).select("id"), () => toast("Ya existía: lo volvimos a mostrar"));
    return run(
      () => products().insert({ restaurant_id: restaurantId, area: "barra", ...v.value, sort: nextSort }).select("id"),
      () => toast.success("Producto agregado"),
    );
  }

  async function quitar() {
    if (!product) return;
    const { id, name } = product;
    await run(
      () => createClient().from("products").update({ active: false }).eq("id", id).select("id"),
      () =>
        toast("Producto quitado", {
          description: name,
          duration: 6000,
          action: {
            label: "Deshacer",
            onClick: async () => {
              const { data, error } = await createClient().from("products").update({ active: true }).eq("id", id).select("id");
              if (error || !data?.length) return void toast.error(FALLO);
              router.refresh();
            },
          },
        }),
    );
  }

  return (
    <>
        <DialogHeader>
          <DialogTitle>{product ? "Editar producto" : "Agregar producto"}</DialogTitle>
          <DialogDescription>{product ? "Cambia los datos de este producto de Barra." : "Producto nuevo en Barra."}</DialogDescription>
        </DialogHeader>
        {confirming ? (
          <>
            <p className="text-base">¿Quitar {product?.name} de Barra? Su historial se guarda.</p>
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
            <label className="grid gap-1 text-sm">
              Nombre
              <Input className={field} value={form.name} onChange={(e) => set("name")(e.target.value)} autoComplete="off" />
            </label>
            <div className="grid gap-1 text-sm">
              <span id="prod-seccion">Sección</span>
              <Select value={form.section || null} onValueChange={(v) => set("section")(String(v ?? ""))}>
                <SelectTrigger className={trigger} aria-labelledby="prod-seccion">
                  <SelectValue placeholder="Elige una sección" />
                </SelectTrigger>
                <SelectContent>
                  {sectionOptions.map((s) => <SelectItem key={s} value={s} className="min-h-11 text-base">{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1 text-sm">
              <span id="prod-unidad">Unidad</span>
              <Select value={form.unit || null} onValueChange={(v) => set("unit")(String(v ?? ""))}>
                <SelectTrigger className={trigger} aria-labelledby="prod-unidad">
                  <SelectValue placeholder="Elige la unidad" />
                </SelectTrigger>
                <SelectContent>
                  {unitOptions.map((u) => <SelectItem key={u} value={u} className="min-h-11 text-base">{u}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1 text-sm">
                Mínimo
                <Input className={field} inputMode="decimal" value={form.min} onChange={(e) => set("min")(e.target.value)} autoComplete="off" />
              </label>
              <label className="grid gap-1 text-sm">
                Máximo
                <Input className={field} inputMode="decimal" value={form.max} onChange={(e) => set("max")(e.target.value)} autoComplete="off" />
              </label>
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {product ? (
                <Button variant="destructive" className="min-h-11" disabled={busy} onClick={() => setConfirming(true)}>
                  <Trash2 strokeWidth={1.75} aria-hidden />
                  Quitar producto
                </Button>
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

export function AgregarProducto({ restaurantId, sections, names, nextSort }: { restaurantId: string; sections: string[]; names: string[]; nextSort: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" className="min-h-11" onClick={() => setOpen(true)}>
        <Plus strokeWidth={1.75} aria-hidden />
        Agregar producto
      </Button>
      <ProductoDialog restaurantId={restaurantId} sections={sections} product={null} names={names} nextSort={nextSort} open={open} onOpenChange={setOpen} />
    </>
  );
}
