"use client";

import { useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { Minus, Plus } from "lucide-react";

const btnBase =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-brand/45 text-brand outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40";
const btn = `${btnBase} bg-cream/60 hover:bg-cream`;

export function Stepper({ label, value, onMinus, onPlus, minusOff, plusOff, disabled }: {
  label: string; value: string; onMinus: () => void; onPlus: () => void; minusOff: boolean; plusOff: boolean; disabled: boolean;
}) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <button type="button" className={btn} onClick={onMinus} disabled={disabled || minusOff} aria-label={`Quitar ${label.toLowerCase()}`}>
        <Minus className="size-4" strokeWidth={1.75} aria-hidden />
      </button>
      <span className="min-w-8 text-center text-[15px] font-medium tabular-nums">{value}</span>
      <button type="button" className={btn} onClick={onPlus} disabled={disabled || plusOff} aria-label={`Sumar ${label.toLowerCase()}`}>
        <Plus className="size-4" strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  );
}

/** Botella abierta: botón con los puntos y una rejilla 0, .1 … .9. */
export function Abierta({ value, label, disabled, onPick }: { value: number; label: string; disabled: boolean; onPick: (points: number) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger disabled={disabled} aria-label={`${label}: ${value.toFixed(1)}`}
        className={`${btn} h-11 min-w-16 w-auto px-3 text-[15px] font-medium tabular-nums`}>
        {value.toFixed(1)}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={4} className="z-50">
          <Popover.Popup aria-label={label} className="rounded-xl bg-popover p-2 shadow-md ring-1 ring-foreground/10 outline-none">
            <div className="grid grid-cols-5 gap-1">
              {Array.from({ length: 10 }, (_, n) => (
                <button key={n} type="button" aria-pressed={Math.round(value * 10) === n}
                  className={`${btnBase} ${Math.round(value * 10) === n ? "bg-primary text-primary-foreground" : "bg-white hover:bg-muted"}`}
                  onClick={() => { onPick(n / 10); setOpen(false); }}>
                  {n === 0 ? "0" : `.${n}`}
                </button>
              ))}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
