"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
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
        className={`flex min-h-11 w-full items-center gap-3 bg-card px-4 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${open ? "rounded-t-2xl border-b border-border" : "rounded-2xl"}`}
      >
        <span className="min-w-0 flex-1 font-medium">No llegó la semana pasada ({rows.length})</span>
        <ChevronDown strokeWidth={1.75} className={`size-5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div id="no-llego">
          <ul>
            {rows.map((r) => (
              <li key={r.id} className="flex min-h-[52px] items-center gap-3 border-b border-border px-4 py-2">
                <span className="min-w-0 flex-1 text-[15px]">{r.name}</span>
                <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                  {num(r.qty)} {r.unit}
                </span>
                <span className={`w-26 shrink-0 rounded-full py-0.5 text-center text-xs font-medium ${r.status === "pedido" ? TONES.ref : TONES.down}`}>
                  {r.status === "pedido" ? "En camino" : "Falta pedir"}
                </span>
                <Button type="button" variant="outline" className="min-h-11" disabled={saving} onClick={() => pass([r])}>
                  Pasar
                </Button>
              </li>
            ))}
          </ul>
          <div className="p-3">
            <Button type="button" className="min-h-11 w-full" disabled={saving} onClick={() => pass(rows)}>
              Pasar todo
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
