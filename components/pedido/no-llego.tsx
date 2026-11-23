"use client";

import { useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { num } from "@/lib/format";
import type { Item } from "./types";
import { TONES } from "./tones";

/** Lo que quedó pendiente o pedido la semana pasada y aún no está en este pedido. */
export function NoLlego({ rows, onPass }: { rows: Item[]; onPass: (rows: Item[]) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const pass = async (r: Item[]) => {
    setSaving(true);
    try {
      await onPass(r);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="surface">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="no-llego"
        onClick={() => setOpen(!open)}
        className={`tocable flex min-h-11 w-full items-center gap-3 bg-card px-4 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${open ? "rounded-t-2xl border-b border-border" : "rounded-2xl"}`}
      >
        <span className="min-w-0 flex-1 font-medium">No llegó la semana pasada ({rows.length})</span>
        <ChevronDown strokeWidth={1.75} className={`size-5 shrink-0 text-brand transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div id="no-llego">
          {/* Arriba y explicado: con 25 artículos, "Pasar todo" abajo no se encontraba. */}
          <div className="grid gap-2 border-b border-border p-3">
            <p className="text-sm text-muted-foreground">Lo que quedó sin llegar. Pásalo a esta semana para que siga en el pedido y no se olvide.</p>
            <Button type="button" className="min-h-11 w-full" disabled={saving} onClick={() => pass(rows)}>
              Pasar todo a esta semana
            </Button>
          </div>
          <ul>
            {rows.map((r) => (
              <li key={r.id} className="flex min-h-[60px] items-center gap-3 border-b border-border px-4 py-2 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] [overflow-wrap:anywhere]">{r.name}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-sm tabular-nums text-muted-foreground">
                    {num(r.qty)} {r.unit}
                    {/* Mismas palabras que cada artículo del pedido. */}
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.status === "pedido" ? TONES.ref : TONES.down}`}>
                      {r.status === "pedido" ? "Pedido" : "Pendiente"}
                    </span>
                  </p>
                </div>
                <Button type="button" className="min-h-11 shrink-0" disabled={saving} onClick={() => pass([r])}>
                  A esta semana
                  <ArrowRight data-icon="inline-end" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
