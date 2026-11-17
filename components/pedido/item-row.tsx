"use client";

import { memo } from "react";
import { Check, Minus, Truck } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { num } from "@/lib/format";
import type { OrderStatus } from "@/lib/reglas/pedido";
import { cn } from "@/lib/utils";
import type { Item } from "./types";

// Semaforo: texto oscurecido (>= 4.5:1 sobre blanco), el relleno usa el color puro.
const STATUS = {
  pendiente: { label: "Pendiente", Icon: Minus, fill: "bg-down", tone: "text-[color-mix(in_oklab,var(--down)_70%,black)]" },
  pedido: { label: "Pedido", Icon: Truck, fill: "bg-ref", tone: "text-[color-mix(in_oklab,var(--ref)_70%,black)]" },
  recibido: { label: "Recibido", Icon: Check, fill: "bg-ok", tone: "text-[color-mix(in_oklab,var(--ok)_70%,black)]" },
} satisfies Record<OrderStatus, { label: string; Icon: typeof Check; fill: string; tone: string }>;

/** Renglon del pedido: toda la fila es el area tactil. Sin `onToggle` es de solo lectura. */
export const ItemRow = memo(function ItemRow({
  item,
  supplier,
  flash,
  onToggle,
}: {
  item: Item;
  supplier?: string | null;
  flash: boolean;
  onToggle?: (id: string) => void;
}) {
  const reduce = useReducedMotion();
  const { label, Icon, fill, tone } = STATUS[item.status];
  const done = item.status === "recibido";
  const body = (
    <>
      <span className={cn("min-w-0 flex-1 text-left text-[15px]", done && "text-muted-foreground line-through")}>
        {item.name}
        {supplier && <span className="block text-xs text-muted-foreground">{supplier}</span>}
      </span>
      <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
        {num(item.qty)} {item.unit}
        {item.from_week && <span className="ml-1.5 text-xs">de la semana pasada</span>}
      </span>
      <span className={cn("flex w-[6.5rem] shrink-0 items-center justify-start gap-1.5 text-xs font-medium", tone)}>
        <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full text-white", fill)}>
          <Icon className="size-3" strokeWidth={2.5} aria-hidden />
        </span>
        {label}
      </span>
    </>
  );
  const cls = cn("flex min-h-[52px] w-full items-center gap-3 px-4 py-2 transition-colors", flash && "bg-amber-100");

  return (
    <motion.li layout={!reduce} id={`item-${item.id}`} className="border-b border-border last:border-b-0">
      {onToggle ? (
        <button
          type="button"
          onClick={() => onToggle(item.id)}
          className={cn(cls, "touch-manipulation active:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring")}
          aria-label={`${item.name}, ${num(item.qty)} ${item.unit}, ${label}. Toca para cambiar el estado`}
        >
          {body}
        </button>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </motion.li>
  );
});
