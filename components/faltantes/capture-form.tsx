"use client";

import { useId, useState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { AREAS, SHORTAGE_SELECT, toShortage, type Area, type CatalogProduct, type Shortage } from "./types";

const field = "h-11 text-base";

type Props = {
  restaurantId: string;
  areas: Area[];
  catalog: CatalogProduct[];
  onAdded: (s: Shortage) => void;
  defaultArea?: Area;
};

/**
 * Captura rapida: area, producto del catalogo (o texto libre) y cantidad.
 * "row": una linea con vidrio propio (lg+). "stack": campos apilados, para el dialogo.
 */
export function CaptureForm({ restaurantId, areas, catalog, onAdded, defaultArea, layout }: Props & { layout: "row" | "stack" }) {
  const areaId = useId();
  const [area, setArea] = useState<Area>(defaultArea && areas.includes(defaultArea) ? defaultArea : areas[0]);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<CatalogProduct | null>(null);
  const [qtyText, setQtyText] = useState("");
  const [busy, setBusy] = useState(false);

  const options = AREAS.filter((a) => areas.includes(a.key)).map((a) => ({ value: a.key, label: a.label }));
  const name = (picked ? picked.name : q).trim();
  const term = q.trim().toLocaleLowerCase("es");
  const matches = picked || !term ? [] : catalog.filter((p) => p.area === area && p.name.toLocaleLowerCase("es").includes(term)).slice(0, 6);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name || busy) return;
    setBusy(true);
    const { data, error } = await createClient()
      .from("shortages")
      .insert({
        restaurant_id: restaurantId,
        area,
        product_id: picked?.id ?? null,
        description: name,
        qty: qtyText.trim() || null,
        status: "capturado",
      })
      .select(SHORTAGE_SELECT)
      .single();
    setBusy(false);
    if (error || !data) {
      toast.error("No se pudo guardar. Intenta de nuevo.");
      return;
    }
    onAdded(toShortage(data));
    toast("Faltante enviado a aprobación");
    setQ("");
    setPicked(null);
    setQtyText("");
  }

  const row = layout === "row";
  // En "stack" las sugerencias van pegadas a Producto, no debajo del teclado.
  const suggestions = matches.length > 0 && (
    <ul className="surface overflow-hidden">
      {matches.map((p) => (
        <li key={p.id} className="border-b border-border last:border-b-0">
          <button type="button" className="flex min-h-11 w-full items-center px-3 text-left active:bg-muted" onClick={() => setPicked(p)}>
            {p.name}
          </button>
        </li>
      ))}
    </ul>
  );
  const submitBtn = (
    <Button type="submit" className={row ? "min-h-11" : "min-h-11 w-full"} disabled={!name || busy}>
      {busy ? <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden /> : <Plus strokeWidth={1.75} aria-hidden />}
      Reportar faltante
    </Button>
  );

  return (
    <form onSubmit={submit} className={row ? "glass grid gap-3 p-3" : "grid gap-3"}>
      <div className={row ? "grid gap-3 lg:grid-cols-[9rem_minmax(0,1fr)_7rem_auto] lg:items-end" : "grid gap-3"}>
        <div className="grid gap-1 text-sm">
          <span id={areaId}>Área</span>
          <Select
            items={options}
            value={area}
            onValueChange={(v) => { setArea(v as Area); setPicked(null); setQ(""); }}
          >
            {/* data-[size=default]: la variante trae h-8 y le gana a h-11 */}
            <SelectTrigger className="w-full bg-white text-base data-[size=default]:h-11" aria-labelledby={areaId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((o) => <SelectItem key={o.value} value={o.value} className="min-h-11 text-base">{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <label className="grid gap-1 text-sm">
          Producto
          <Input
            className={field}
            value={picked ? picked.name : q}
            onChange={(e) => { setPicked(null); setQ(e.target.value); }}
            placeholder="Ej. pulpo"
            autoComplete="off"
          />
        </label>
        {!row && suggestions}
        <label className="grid gap-1 text-sm">
          Cantidad
          <Input className={field} value={qtyText} onChange={(e) => setQtyText(e.target.value)} placeholder="2 kg" autoComplete="off" />
        </label>
        {row && submitBtn}
      </div>
      {row && suggestions}
      {!row && submitBtn}
    </form>
  );
}

/** Debajo de lg el formulario vive en un dialogo; se cierra al reportar. */
export function ReportDialog({ onAdded, ...rest }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button className="min-h-11 w-full sm:w-auto lg:hidden" />}>
        <Plus strokeWidth={1.75} aria-hidden />
        Reportar faltante
      </DialogTrigger>
      <DialogContent className="glass max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reportar faltante</DialogTitle>
          <DialogDescription>Lo que se acabó, para que lo apruebe el jefe de área.</DialogDescription>
        </DialogHeader>
        <CaptureForm {...rest} layout="stack" onAdded={(s) => { onAdded(s); setOpen(false); }} />
      </DialogContent>
    </Dialog>
  );
}
