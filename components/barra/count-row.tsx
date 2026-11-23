"use client";

import { memo } from "react";
import { CircleCheck, Pencil } from "lucide-react";
import { num } from "@/lib/format";
import type { OrderStatus } from "@/lib/reglas/pedido";
import { Abierta, Stepper } from "./contador";
import { ORDER_TEXT, status, type BarProduct, type Count, type Tone } from "./board";

const DOT = { down: "bg-down", ref: "bg-ref", ok: "bg-ok" } as const;

export const CountRow = memo(function CountRow({ product, count, unsaved, canEdit, tone, counted, orderStatus, onChange, onEdit }: {
  product: BarProduct;
  count: Count | null;
  unsaved: boolean;
  canEdit: boolean;
  tone: Tone | null;
  counted: boolean;
  /** Estado del producto en el pedido mas reciente, o null si no esta. */
  orderStatus: OrderStatus | null;
  onChange: (id: string, c: Count) => void;
  /** Abre la edicion del producto; null si no se puede editar. */
  onEdit: ((p: BarProduct) => void) | null;
}) {
  const st = status(product, count);
  const c = count ?? { bottles: 0, points: 0 };
  const set = (bottles: number, points: number) => onChange(product.id, { bottles, points: Math.round(points * 10) / 10 });
  const hasLimits = product.min_qty !== null || product.max_qty !== null;
  // spans y no <p>: un <p> dentro de un <button> no es HTML valido. Se llama como funcion (no como componente) para no remontar el boton en cada render.
  const wrap = (children: React.ReactNode) =>
    onEdit ? (
      <button type="button" aria-label={`Editar ${product.name}`} onClick={() => onEdit(product)}
        className="block min-h-11 min-w-0 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        {children}
      </button>
    ) : (
      <div className="min-w-0">{children}</div>
    );

  return (
    <li className="grid gap-2 border-b border-border px-4 py-3 last:border-b-0 sm:grid-cols-[1fr_auto] sm:items-center">
      {wrap(
        <>
        <span className="flex flex-wrap items-center gap-2 text-[15px]">
          {tone && <span className={`size-2 shrink-0 rounded-full ${DOT[tone]}`} aria-hidden />}
          {product.name}
          {onEdit && <Pencil className="size-3.5 text-brand/70" strokeWidth={1.75} aria-hidden />}
          {counted && <CircleCheck className="size-4 text-[color-mix(in_oklab,var(--ok)_65%,black)]" strokeWidth={1.75} role="img" aria-label="Contado esta semana" />}
        </span>
        <span className="block text-xs text-muted-foreground">
          {st ? `Existencia ${num(st.s)}` : "Sin conteo"}
          {hasLimits && ` · Mín ${product.min_qty === null ? "—" : num(product.min_qty)} · Máx ${product.max_qty === null ? "—" : num(product.max_qty)}`}
          {unsaved && " · Sin guardar"}
        </span>
        {/* Con minimo el renglon siempre ocupa su lugar: al cambiar de color no empuja los contadores bajo el dedo */}
        {product.min_qty !== null && (
          <span
            className={`block min-h-4 text-xs font-medium ${
              tone === "down"
                ? "text-[color-mix(in_oklab,var(--down)_75%,black)]"
                : tone === "ref"
                  ? "text-[color-mix(in_oklab,var(--ref)_60%,black)]"
                  : ""
            }`}
          >
            {tone === "down" && (st && st.suggested > 0 ? `Pedir ${num(st.suggested)} ${product.purchase_unit ?? product.unit}` : "Bajo mínimo")}
            {tone === "ref" && (orderStatus ? ORDER_TEXT[orderStatus] : "Ya en el pedido")}
          </span>
        )}
        </>,
      )}
      <div className="flex items-end gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-[11px] text-muted-foreground">Botellas</span>
          <Stepper label="Botellas" value={String(c.bottles)} disabled={!canEdit} minusOff={c.bottles <= 0}
            plusOff={false} onMinus={() => set(c.bottles - 1, c.points)} onPlus={() => set(c.bottles + 1, c.points)} />
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[11px] text-muted-foreground">Abierta</span>
          <Abierta value={c.points} label="Puntos de la botella abierta" disabled={!canEdit} onPick={(n) => set(c.bottles, n)} />
        </div>
      </div>
    </li>
  );
});
