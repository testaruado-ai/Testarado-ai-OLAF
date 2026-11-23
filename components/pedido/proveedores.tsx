"use client";

import { useMemo, useState } from "react";
import { ChevronRight, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { createClient } from "@/lib/supabase/client";
import { AREAS, type Area, type Product, type Supplier } from "./types";

const field = "h-11 text-base";
// data-[size=default]: la variante trae h-8 y le gana a h-11
const trigger = "w-full bg-white text-base data-[size=default]:h-11";
const ERROR = "No se pudo guardar. Intenta de nuevo.";
const TODAS = "__todas";
const NINGUNO = "__ninguno"; // "Sin proveedor": deshace una asignación equivocada
const byName = (a: Supplier, b: Supplier) => a.name.localeCompare(b.name, "es");
/** Semáforo del proveedor, en el orden de la lista: listo, le falta el teléfono para mandarle el pedido, o no se usa. */
const ESTADOS = [
  { dot: "bg-ok", label: "Listo para pedir" },
  { dot: "bg-ref", label: "Falta teléfono" },
  { dot: "bg-muted-foreground/40", label: "Sin productos" },
] as const;
const productos = (n: number) => (n === 0 ? "Sin productos" : n === 1 ? "1 producto" : `${n} productos`);

/** Alta y edicion de proveedores, y asignacion en bloque a productos. Solo dueño y jefes. */
export function Proveedores({
  restaurantId,
  suppliers,
  products,
  areas,
  onSuppliers,
  onAssigned,
}: {
  restaurantId: string;
  suppliers: Supplier[];
  products: Product[];
  areas: Area[];
  onSuppliers: (s: Supplier[]) => void;
  onAssigned: (productIds: string[], supplierId: string | null) => void;
}) {
  const sorted = useMemo(() => [...suppliers].sort(byName), [suppliers]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of products) if (p.supplier_id) m.set(p.supplier_id, (m.get(p.supplier_id) ?? 0) + 1);
    return m;
  }, [products]);
  const estado = (s: Supplier) => (!counts.get(s.id) ? 2 : s.phone ? 0 : 1);
  // sort es estable: dentro de cada estado queda por nombre.
  const list = [...sorted].sort((a, b) => estado(a) - estado(b));
  const nameOf = (id: string | null) => suppliers.find((s) => s.id === id)?.name ?? "Sin proveedor";

  // Lista: edicion en linea y alta
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  const startEdit = (s: Supplier) => {
    setAdding(false);
    setEditing(s.id);
    setName(s.name);
    setPhone(s.phone ?? "");
  };
  const startAdd = () => {
    setEditing(null);
    setAdding(true);
    setName("");
    setPhone("");
  };
  const cancel = () => {
    setEditing(null);
    setAdding(false);
  };

  async function save() {
    const n = name.trim();
    if (!n) return;
    const p = phone.trim() || null;
    setBusy(true);
    const q = createClient().from("suppliers");
    const { data, error } = await (editing
      ? q.update({ name: n, phone: p }).eq("id", editing)
      : q.insert({ restaurant_id: restaurantId, name: n, phone: p })
    )
      .select("id, name, phone")
      .single();
    setBusy(false);
    if (error || !data) return void toast.error(ERROR);
    onSuppliers(editing ? suppliers.map((s) => (s.id === data.id ? data : s)) : [...suppliers, data]);
    cancel();
  }

  // Asignar en bloque
  const [area, setArea] = useState<Area>(areas[0]);
  const [section, setSection] = useState(TODAS);
  const [onlyFree, setOnlyFree] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState("");

  const inArea = useMemo(() => products.filter((p) => p.area === area), [products, area]);
  const sections = useMemo(
    () => [...new Set(inArea.map((p) => p.section).filter((s): s is string => !!s))].sort((a, b) => a.localeCompare(b, "es")),
    [inArea],
  );
  const shown = inArea.filter((p) => (section === TODAS || p.section === section) && (!onlyFree || !p.supplier_id));
  // Solo cuentan los marcados que siguen a la vista (al cambiar de filtro no se asigna nada oculto).
  const ids = [...picked].filter((id) => shown.some((p) => p.id === id));

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  async function assign() {
    if (!ids.length || !target) return;
    const supplierId = target === NINGUNO ? null : target;
    setBusy(true);
    const { data, error } = await createClient().from("products").update({ supplier_id: supplierId }).in("id", ids).select("id");
    setBusy(false);
    // RLS no da error cuando no deja actualizar: se compara lo que si cambio.
    if (error || data?.length !== ids.length) return void toast.error(ERROR);
    onAssigned(ids, supplierId);
    setPicked(new Set());
    toast("Listo");
  }

  const form = (
    <div className="grid gap-2 rounded-xl border border-border bg-white/70 p-3">
      <label className="grid gap-1 text-sm">
        Nombre
        <Input className={field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </label>
      <label className="grid gap-1 text-sm">
        Teléfono
        <Input className={field} type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" />
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" className="min-h-11" onClick={cancel}>
          Cancelar
        </Button>
        <Button type="button" className="min-h-11" disabled={!name.trim() || busy} onClick={save}>
          Guardar
        </Button>
      </div>
    </div>
  );

  return (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" className="min-h-11" />}>
        <Truck strokeWidth={1.75} aria-hidden />
        Proveedores
      </SheetTrigger>
      <SheetContent side="bottom" className="glass max-h-[92dvh] overflow-y-auto rounded-t-2xl p-4 sm:mx-auto sm:max-w-lg">
        <SheetHeader className="p-0 pr-12">
          <SheetTitle>Proveedores</SheetTitle>
          <SheetDescription>Teléfonos y qué le compras a cada uno.</SheetDescription>
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground" aria-hidden>
            {ESTADOS.map(({ dot, label }) => (
              <span key={label} className="inline-flex items-center gap-1.5">
                <span className={`size-2 rounded-full ${dot}`} />
                {label}
              </span>
            ))}
          </p>
        </SheetHeader>

        <section className="grid gap-2">
          <ul className="grid gap-2">
            {list.map((s) =>
              editing === s.id ? (
                <li key={s.id}>{form}</li>
              ) : (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => startEdit(s)}
                    className="tocable flex min-h-14 w-full items-center gap-3 rounded-xl bg-white/70 px-3 py-2 text-left"
                  >
                    <span className={`size-2.5 shrink-0 rounded-full ${ESTADOS[estado(s)].dot}`} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium [overflow-wrap:anywhere]">{s.name}</span>
                      <span
                        className={`block text-xs ${estado(s) === 1 ? "font-medium text-[color-mix(in_oklab,var(--ref)_60%,black)]" : "text-muted-foreground"}`}
                      >
                        {s.phone || "Sin teléfono"}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{productos(counts.get(s.id) ?? 0)}</span>
                    <ChevronRight className="size-4 shrink-0 text-brand" aria-hidden />
                  </button>
                </li>
              ),
            )}
          </ul>
          {adding ? (
            form
          ) : (
            <Button type="button" variant="outline" className="min-h-11" onClick={startAdd}>
              Agregar proveedor
            </Button>
          )}
        </section>

        <section className="grid gap-3 border-t border-border pt-4">
          <h3 className="font-medium">Asignar productos</h3>
          <div className="grid grid-cols-2 gap-3">
            <Select
              value={area}
              onValueChange={(v) => {
                setArea(v as Area);
                setSection(TODAS);
                setPicked(new Set());
              }}
            >
              <SelectTrigger className={trigger} aria-label="Área">
                <SelectValue>{AREAS.find((a) => a.key === area)?.label}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {AREAS.filter((a) => areas.includes(a.key)).map((a) => (
                  <SelectItem key={a.key} value={a.key} className="min-h-11 text-base">
                    {a.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={section} onValueChange={(v) => setSection(String(v))}>
              <SelectTrigger className={trigger} aria-label="Sección">
                <SelectValue>{section === TODAS ? "Todas" : section}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={TODAS} className="min-h-11 text-base">
                  Todas
                </SelectItem>
                {sections.map((s) => (
                  <SelectItem key={s} value={s} className="min-h-11 text-base">
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="size-5" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} />
            Sin proveedor
          </label>
          <ul className="surface max-h-64 overflow-y-auto">
            {shown.map((p) => (
              <li key={p.id} className="border-b border-border last:border-b-0">
                <label className="flex min-h-11 items-center gap-3 px-3 py-1">
                  <input type="checkbox" className="size-5 shrink-0" checked={picked.has(p.id)} onChange={() => toggle(p.id)} />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{p.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{nameOf(p.supplier_id)}</span>
                </label>
              </li>
            ))}
            {!shown.length && <li className="p-3 text-center text-sm text-muted-foreground">No hay productos.</li>}
          </ul>
          <Select value={target || null} onValueChange={(v) => setTarget(String(v ?? ""))}>
            <SelectTrigger className={trigger} aria-label="Proveedor">
              <SelectValue placeholder="Elige un proveedor">
                {target === NINGUNO ? "Sin proveedor" : suppliers.find((s) => s.id === target)?.name}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NINGUNO} className="min-h-11 text-base text-muted-foreground">
                Sin proveedor
              </SelectItem>
              {sorted.map((s) => (
                <SelectItem key={s.id} value={s.id} className="min-h-11 text-base">
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant={target === NINGUNO ? "destructive" : "default"}
            className="min-h-11"
            disabled={!ids.length || !target || busy}
            onClick={assign}
          >
            {target === NINGUNO ? `Quitar proveedor a ${ids.length}` : `Asignar a ${ids.length}`}
          </Button>
        </section>
      </SheetContent>
    </Sheet>
  );
}
