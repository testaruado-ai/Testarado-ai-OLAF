"use client";

import { memo, useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { CircleCheck, Minus, Plus } from "lucide-react";
import { num } from "@/lib/format";
import type { OrderStatus } from "@/lib/reglas/pedido";
import { ORDER_TEXT, status, type BarProduct, type Count, type Tone } from "./board";

const DOT = { down: "bg-down", ref: "bg-ref", ok: "bg-ok" } as const;

const btnBase =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-border outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40";
const btn = `${btnBase} bg-white hover:bg-muted`;

function Stepper({ label, value, onMinus, onPlus, minusOff, plusOff, disabled }: {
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

export const CountRow = memo(function CountRow({ product, count, unsaved, canEdit, tone, counted, orderStatus, onChange }: {
  product: BarProduct;
  count: Count | null;
  unsaved: boolean;
  canEdit: boolean;
  tone: Tone | null;
  counted: boolean;
  /** Estado del producto en el pedido mas reciente, o null si no esta. */
  orderStatus: OrderStatus | null;
  onChange: (id: string, c: Count) => void;
}) {
  const st = status(product, count);
  const c = count ?? { bottles: 0, points: 0 };
  const set = (bottles: number, points: number) => onChange(product.id, { bottles, points: Math.round(points * 10) / 10 });
  const [open, setOpen] = useState(false);
  const hasLimits = product.min_qty !== null || product.max_qty !== null;

  return (
    <li className="grid gap-2 border-b border-border px-4 py-3 last:border-b-0 sm:grid-cols-[1fr_auto] sm:items-center">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-[15px]">
          {tone && <span className={`size-2 shrink-0 rounded-full ${DOT[tone]}`} aria-hidden />}
          {product.name}
          {counted && <CircleCheck className="size-4 text-[color-mix(in_oklab,var(--ok)_65%,black)]" strokeWidth={1.75} role="img" aria-label="Contado esta semana" />}
        </p>
        <p className="text-xs text-muted-foreground">
          {st ? `Existencia ${num(st.s)}` : "Sin conteo"}
          {hasLimits && ` · Mín ${product.min_qty === null ? "—" : num(product.min_qty)} · Máx ${product.max_qty === null ? "—" : num(product.max_qty)}`}
          {unsaved && " · Sin guardar"}
        </p>
        {/* Con minimo el renglon siempre ocupa su lugar: al cambiar de color no empuja los contadores bajo el dedo */}
        {product.min_qty !== null && (
          <p
            className={`min-h-4 text-xs font-medium ${
              tone === "down"
                ? "text-[color-mix(in_oklab,var(--down)_75%,black)]"
                : tone === "ref"
                  ? "text-[color-mix(in_oklab,var(--ref)_60%,black)]"
                  : ""
            }`}
          >
            {tone === "down" && (st && st.suggested > 0 ? `Pedir ${num(st.suggested)} ${product.purchase_unit ?? product.unit}` : "Bajo mínimo")}
            {tone === "ref" && (orderStatus ? ORDER_TEXT[orderStatus] : "Ya en el pedido")}
          </p>
        )}
      </div>
      <div className="flex items-end gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] text-muted-foreground">Botellas</span>
          <Stepper label="Botellas" value={String(c.bottles)} disabled={!canEdit} minusOff={c.bottles <= 0}
            plusOff={false} onMinus={() => set(c.bottles - 1, c.points)} onPlus={() => set(c.bottles + 1, c.points)} />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[11px] text-muted-foreground">Abierta</span>
          <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger disabled={!canEdit} aria-label={`Puntos de la botella abierta: ${c.points.toFixed(1)}`}
              className={`${btn} h-11 min-w-16 w-auto px-3 text-[15px] font-medium tabular-nums`}>
              {c.points.toFixed(1)}
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Positioner sideOffset={4} className="z-50">
                <Popover.Popup aria-label="Puntos de la botella abierta" className="rounded-xl bg-popover p-2 shadow-md ring-1 ring-foreground/10 outline-none">
                  <div className="grid grid-cols-5 gap-1">
                    {Array.from({ length: 10 }, (_, n) => (
                      <button key={n} type="button" aria-pressed={Math.round(c.points * 10) === n}
                        className={`${btnBase} ${Math.round(c.points * 10) === n ? "bg-primary text-primary-foreground" : "bg-white hover:bg-muted"}`}
                        onClick={() => { set(c.bottles, n / 10); setOpen(false); }}>
                        {n === 0 ? "0" : `.${n}`}
                      </button>
                    ))}
                  </div>
                </Popover.Popup>
              </Popover.Positioner>
            </Popover.Portal>
          </Popover.Root>
        </div>
      </div>
    </li>
  );
});
