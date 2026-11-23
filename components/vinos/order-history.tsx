"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, FileText, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { num } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { longDateEs, orderState, type OrderState, type SavedOrder } from "./order-doc";

// Semaforo: texto oscurecido sobre fondo claro; el relleno del circulo usa el color puro.
const STATE: Record<OrderState, { label: string; pill: string }> = {
  en_camino: { label: "En camino", pill: "bg-ref/20 text-[color-mix(in_oklab,var(--ref)_60%,black)]" },
  parcial: { label: "Llegó en parte", pill: "bg-ref/20 text-[color-mix(in_oklab,var(--ref)_60%,black)]" },
  recibido: { label: "Recibido", pill: "bg-ok/20 text-[color-mix(in_oklab,var(--ok)_65%,black)]" },
};

const bottles = (n: number) => `${num(n)} ${n === 1 ? "botella" : "botellas"}`;

export function OrderHistory({ orders, supplierNames, wineNames, canEdit, onPdf }: {
  orders: SavedOrder[];
  supplierNames: Record<string, string>;
  wineNames: Record<string, string>;
  canEdit: boolean;
  onPdf: (order: SavedOrder) => Promise<void>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);
  // Estado optimista por renglon; mientras guarda, la fila queda deshabilitada (un doble toque nunca duplica la entrada de stock).
  const [over, setOver] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const [seen, setSeen] = useState(orders);
  if (seen !== orders) {
    // Llegaron datos nuevos del servidor: se sueltan los optimistas, salvo los que aun guardan.
    setSeen(orders);
    setOver((o) => Object.fromEntries(Object.entries(o).filter(([id]) => saving.has(id))));
  }

  async function toggle(id: string, value: string | null) {
    if (saving.has(id)) return;
    setSaving((s) => new Set(s).add(id));
    setOver((o) => ({ ...o, [id]: value }));
    const { error } = await createClient().from("wine_order_lines").update({ received_at: value }).eq("id", id);
    setSaving((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
    if (error) {
      setOver((o) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id)));
      toast.error("No se pudo guardar. Intenta de nuevo.");
      return;
    }
    router.refresh(); // el trigger ya movio el stock; el catalogo y el estado del pedido se actualizan
  }

  async function pdf(o: SavedOrder) {
    setPdfBusy(o.id);
    await onPdf(o);
    setPdfBusy(null);
  }

  return (
    <div className="surface overflow-hidden">
      <h3 className="border-b border-border px-4 py-2 font-display text-lg">Pedidos guardados</h3>
      {orders.length ? (
        <ul>
          {orders.map((o) => {
            // Orden estable por nombre: la consulta anidada no garantiza orden y la fila tocada saltaria tras cada refresh.
            const lines = o.lines.map((l) => ({ ...l, received_at: l.id in over ? over[l.id] : l.received_at })).sort((a, b) => (wineNames[a.wine_id] ?? "").localeCompare(wineNames[b.wine_id] ?? "") || a.id.localeCompare(b.id));
            const estado = orderState(lines);
            const st = STATE[estado];
            // Llegó en parte: lo que falta se ve sin abrir "Recibir" (pedido de Alex, 2026-11-22).
            const faltan = estado === "parcial"
              ? lines.filter((l) => l.received_at === null).map((l) => `${wineNames[l.wine_id] ?? "Vino eliminado"} (${num(l.qty)})`).join(", ")
              : "";
            return (
              <li key={o.id} className="border-b border-border last:border-b-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-40">
                    <div className="font-medium">{longDateEs(o.ordered_on)}</div>
                    <div className="text-xs text-muted-foreground">
                      {(o.supplier_id && supplierNames[o.supplier_id]) || "Sin proveedor"} · {bottles(o.lines.reduce((s, l) => s + l.qty, 0))}
                    </div>
                  </div>
                  <span className={cn("rounded-full px-2.5 py-1 text-xs font-medium", st.pill)}>{st.label}</span>
                  {faltan && <p className="w-full text-xs font-medium text-[color-mix(in_oklab,var(--ref)_60%,black)]">Faltan: {faltan}</p>}
                  <div className="flex w-full gap-2 sm:w-auto">
                    <Button variant="outline" className="min-h-11 flex-1 sm:flex-none" onClick={() => pdf(o)} disabled={pdfBusy === o.id}>
                      <FileText strokeWidth={1.75} aria-hidden />
                      PDF
                    </Button>
                    {canEdit && (
                      <Button
                        variant="outline"
                        className="min-h-11 flex-1 sm:flex-none"
                        aria-expanded={open === o.id}
                        onClick={() => setOpen(open === o.id ? null : o.id)}
                      >
                        <Truck strokeWidth={1.75} aria-hidden />
                        Recibir
                      </Button>
                    )}
                  </div>
                </div>
                {canEdit && open === o.id && (
                  <ul className="border-t border-border bg-muted/30">
                    {lines.map((l) => {
                      const got = l.received_at !== null;
                      const name = wineNames[l.wine_id] ?? "Vino eliminado";
                      return (
                        <li key={l.id} className="border-b border-border last:border-b-0">
                          <button
                            type="button"
                            disabled={saving.has(l.id)}
                            onClick={() => toggle(l.id, got ? null : new Date().toISOString())}
                            className="flex min-h-11 w-full touch-manipulation items-center gap-3 px-4 py-2 text-left transition-colors active:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:opacity-60"
                            aria-label={`${name}, ${bottles(l.qty)}, ${got ? "llegó" : "en camino"}. Toca para cambiar`}
                          >
                            <span className={cn("min-w-0 flex-1 text-[15px]", got && "text-muted-foreground line-through")}>{name}</span>
                            <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{bottles(l.qty)}</span>
                            <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-white", got ? "bg-ok" : "bg-ref")}>
                              {got ? <Check className="size-3.5" strokeWidth={2.5} aria-hidden /> : <Truck className="size-3.5" strokeWidth={2.5} aria-hidden />}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="p-6 text-sm text-muted-foreground">Todavía no hay pedidos guardados.</p>
      )}
    </div>
  );
}
