"use client";

import { useState } from "react";
import { LoaderCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { num } from "@/lib/format";
import { learn, MIN_WEEKS, suggest } from "@/lib/reglas/pedido";
import type { NewRow } from "./orden";
import type { Item, Product } from "./types";

/** Sugiere lo que casi siempre se pide en esta area y aun no esta en el pedido. Solo con 4+ semanas de historial. */
export function SugerirPedido({
  area,
  learned,
  catalog,
  items,
  onAdd,
}: {
  area: "cocina" | "limpieza";
  learned: ReturnType<typeof learn>;
  catalog: Product[];
  items: Item[];
  onAdd: (rows: NewRow[]) => Promise<boolean>;
}) {
  const [rows, setRows] = useState<ReturnType<typeof suggest> | null>(null);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const weeks = learned.weeksByArea[area];
  const young = weeks < MIN_WEEKS;
  const name = (id: string) => catalog.find((p) => p.id === id)?.name;
  const chosen = (rows ?? []).filter((r) => !off.has(r.product_id));

  async function add() {
    setBusy(true);
    try {
      const ok = await onAdd(chosen.map((r) => ({ ...r, status: "pendiente" as const, from_week: null })));
      if (ok) setRows(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        disabled={young}
        onClick={() => {
          setOff(new Set());
          setRows(suggest(area, learned.weeksByArea, learned.stats, new Set(items.map((i) => i.product_id))).filter((r) => name(r.product_id)));
        }}
      >
        <Sparkles strokeWidth={1.75} aria-hidden />
        {young ? `Aprende con ${MIN_WEEKS} semanas (lleva ${weeks})` : "Sugerir pedido"}
      </Button>
      <Dialog open={!!rows} onOpenChange={(o) => !o && !busy && setRows(null)}>
        <DialogContent className="glass max-h-[85dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Sugerir pedido</DialogTitle>
            <DialogDescription>Lo que sueles pedir y aún no está en esta semana.</DialogDescription>
          </DialogHeader>
          {rows && !rows.length && <p className="text-sm text-muted-foreground">No hay nada que sugerir esta semana.</p>}
          {rows && rows.length > 0 && (
            <>
              <ul className="surface divide-y divide-border">
                {rows.map((r) => (
                  <li key={r.product_id}>
                    <label className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 shrink-0"
                        checked={!off.has(r.product_id)}
                        onChange={(e) =>
                          setOff((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.delete(r.product_id);
                            else next.add(r.product_id);
                            return next;
                          })
                        }
                      />
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        {name(r.product_id)} — {num(r.qty)} {r.unit}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <Button className="min-h-11" disabled={!chosen.length || busy} onClick={add}>
                {busy && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
                Agregar {chosen.length} al pedido
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
