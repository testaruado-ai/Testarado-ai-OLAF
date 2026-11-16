"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useRealtime } from "@/lib/realtime";
import { nextStatus, progress, type OrderStatus } from "@/lib/reglas/pedido";
import { createClient } from "@/lib/supabase/client";
import type { Role } from "@/lib/tenant";
import { AddItem } from "./add-item";
import { CopyPending } from "./copy-pending";
import { ItemRow } from "./item-row";
import { mergeItem } from "./merge";
import { groupSections } from "./sections";
import { SubirPdf } from "./subir-pdf";
import { AREAS, ITEM_SELECT, toItem, type Area, type Item, type Product } from "./types";

type Filter = "todo" | "pendientes";

export function PedidoBoard({
  restaurant,
  orderId,
  orderWeek,
  timezone,
  role,
  areas,
  initialItems,
  initialProducts,
}: {
  restaurant: { id: string; name: string };
  orderId: string;
  orderWeek: string;
  timezone: string;
  role: Role;
  areas: string[];
  initialItems: Item[];
  initialProducts: Product[];
}) {
  const canEdit = (a: Area) => role === "dueno" || (role === "jefe" && areas.includes(a));
  // Fuera del dueño, cada quien ve solo el pedido de sus areas.
  const tabs = role === "dueno" ? AREAS : AREAS.filter((a) => areas.includes(a.key));
  const [items, setItems] = useState(initialItems);
  const [products, setProducts] = useState(initialProducts);
  // Abre en la primera area propia; el dueño, en cocina.
  const [area, setArea] = useState<Area>(() => (role === "dueno" ? undefined : AREAS.find((a) => areas.includes(a.key))?.key) ?? "cocina");
  const [filter, setFilter] = useState<Filter>("todo");
  const [flash, setFlash] = useState<string | null>(null);
  // Seccion abierta por area; sin clave = cerradas (salvo areas con una sola seccion).
  const [open, setOpen] = useState<Partial<Record<Area, string | null>>>({});
  const reduce = useReducedMotion();
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  });

  // Los titulos de seccion se pegan justo debajo de la cabecera, que mide lo que mida.
  const head = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = head.current;
    if (!el) return;
    const ro = new ResizeObserver(() => el.parentElement?.style.setProperty("--head", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const patch = (id: string, f: (i: Item) => Item) => setItems((prev) => prev.map((i) => (i.id === id ? f(i) : i)));

  const toggle = useCallback(async (id: string) => {
    const prev = itemsRef.current.find((i) => i.id === id);
    if (!prev) return;
    const status = nextStatus(prev.status);
    // Se conserva el updated_at del servidor: cualquier evento posterior gana en mergeItem, sin depender del reloj del cliente.
    setItems((all) => all.map((i) => (i.id === id ? { ...i, status } : i)));
    const { data, error } = await createClient()
      .from("order_items")
      .update({ status })
      .eq("id", id)
      .select("id, status, updated_at")
      .single();
    if (error || !data) {
      // Revierte solo si la fila sigue en el estado que puso esta peticion (otro toque o evento ya pudo cambiarla).
      setItems((all) => all.map((i) => (i.id === id && i.status === status ? { ...i, status: prev.status } : i)));
      toast.error("No se pudo guardar. Intenta de nuevo.");
      return;
    }
    // Se adopta la hora del servidor de nuestro propio cambio (solo si la fila sigue en ese estado).
    setItems((all) => all.map((i) => (i.id === id && i.status === data.status ? { ...i, updated_at: data.updated_at } : i)));
  }, []);

  // Al volver o reconectar: se relee el pedido y se concilia por updated_at (lo borrado mientras tanto desaparece).
  const resync = async () => {
    const { data } = await createClient().from("order_items").select(ITEM_SELECT).eq("order_id", orderId);
    if (!data) return;
    setItems((prev) => {
      const local = new Map(prev.map((i) => [i.id, i]));
      return data.map(toItem).map((i) => {
        const l = local.get(i.id);
        return l ? mergeItem(l, i) : i;
      });
    });
  };

  useRealtime("order_items", restaurant.id, async (payload) => {
    if (payload.eventType === "DELETE") {
      setItems((prev) => prev.filter((i) => i.id !== payload.old.id));
      return;
    }
    const row = payload.new;
    if (row.order_id !== orderId) return;
    if (payload.eventType === "UPDATE") {
      patch(row.id, (i) =>
        mergeItem(i, { ...i, status: row.status as OrderStatus, qty: Number(row.qty), unit: row.unit ?? i.unit, updated_at: row.updated_at }),
      );
      return;
    }
    // INSERT: el evento no trae el producto, se pide ese renglon con su join.
    const { data } = await createClient().from("order_items").select(ITEM_SELECT).eq("id", row.id).single();
    if (data) setItems((prev) => (prev.some((i) => i.id === row.id) ? prev : [...prev, toItem(data)]));
  }, resync);

  const label = AREAS.find((a) => a.key === area)!.label;
  const inArea = useMemo(() => items.filter((i) => i.area === area), [items, area]);
  const p = progress(inArea);
  const pendientes = p.total - p.pedido - p.recibido;
  const pending = useMemo(() => inArea.filter((i) => i.status === "pendiente"), [inArea]);
  const groups = useMemo(() => groupSections(inArea), [inArea]);
  const visible = filter === "pendientes" ? groups.filter((g) => g.pendientes > 0) : groups;
  const openSec = open[area] !== undefined ? open[area] : groups.length === 1 ? groups[0].section : null;

  const show = (item: Pick<Item, "id" | "area" | "section">) => {
    setFilter("todo");
    setOpen((o) => ({ ...o, [item.area]: item.section }));
    setFlash(item.id);
    // Espera a que termine de abrir la seccion.
    setTimeout(() => document.getElementById(`item-${item.id}`)?.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" }), 300);
    setTimeout(() => setFlash(null), 2100);
  };

  // Safari no ancla el scroll: al colapsarse una seccion larga por encima, la tocada se va fuera de pantalla.
  const clickSection = (secId: string, next: string | null) => {
    setOpen((o) => ({ ...o, [area]: next }));
    setTimeout(() => {
      const el = document.getElementById(secId);
      if (el && head.current && el.getBoundingClientRect().top < head.current.getBoundingClientRect().bottom) {
        el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
      }
    }, 260);
  };

  if (!tabs.length) return <p className="surface p-6 text-center text-sm text-muted-foreground">Tu área no tiene pedido.</p>;

  return (
    <div style={{ "--head": "9rem" } as React.CSSProperties}>
      <div ref={head} className="glass sticky top-2 z-20 grid gap-3 p-3">
        <Tabs value={area} onValueChange={(v) => setArea(v as Area)}>
          {/* h-auto: la variante trae h-8 y la pestaña activa se salia de la lista */}
          <TabsList className="w-full group-data-horizontal/tabs:h-auto">
            {tabs.map((a) => {
              const ap = progress(items.filter((i) => i.area === a.key));
              const falta = ap.total - ap.pedido - ap.recibido;
              return (
                <TabsTrigger key={a.key} value={a.key} className="min-h-11 flex-col items-stretch gap-1 px-2 py-1.5 data-active:bg-white">
                  <span className="flex items-center justify-between gap-1">
                    {a.label}
                    {falta > 0 && <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${TONES.down}`}>{falta}</span>}
                  </span>
                  <span className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <span className="block h-full bg-ok" style={{ width: `${ap.pct}%` }} />
                  </span>
                  <span className="text-left text-[10px] font-normal tabular-nums text-muted-foreground">{ap.pct}% recibido</span>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </Tabs>
        <div className="grid gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-medium">{label} · {count(p.total, "artículo")}</p>
            <p className="font-display text-xl leading-none tabular-nums">{p.pct}%</p>
          </div>
          <div
            role="img"
            aria-label={`${p.pct}% recibido: ${count(p.recibido, "recibido")}, ${count(p.pedido, "pedido")}, ${count(pendientes, "pendiente")}`}
            className="flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted"
          >
            {SEMAFORO.map(({ key, fill }) => {
              const n = { recibido: p.recibido, pedido: p.pedido, pendiente: pendientes }[key];
              return n > 0 && <span key={key} className={fill} style={{ width: `${(n / p.total) * 100}%` }} />;
            })}
          </div>
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums" aria-hidden>
            {SEMAFORO.map(({ key, fill }) => (
              <span key={key} className="inline-flex items-center gap-1.5">
                <span className={`size-2 rounded-full ${fill}`} />
                {count({ recibido: p.recibido, pedido: p.pedido, pendiente: pendientes }[key], key)}
              </span>
            ))}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ToggleGroup
            value={[filter]}
            onValueChange={(v) => v[0] && setFilter(v[0] as Filter)}
            variant="outline"
            aria-label="Filtro"
          >
            <ToggleGroupItem value="todo" className="min-h-11 px-4">Todo</ToggleGroupItem>
            <ToggleGroupItem value="pendientes" className="min-h-11 px-4">Pendientes</ToggleGroupItem>
          </ToggleGroup>
          <div className="flex flex-wrap items-center gap-2">
            <CopyPending title={`Pedido ${restaurant.name} – ${label}`} items={pending} />
            {canEdit(area) && area !== "barra" && (
              <SubirPdf
                restaurantId={restaurant.id}
                orderId={orderId}
                orderWeek={orderWeek}
                timezone={timezone}
                catalog={products.filter((x) => x.area === area)}
                items={items}
                onAdded={(added) => setItems((prev) => [...prev, ...added.filter((a) => !prev.some((i) => i.id === a.id))])}
              />
            )}
            {canEdit(area) && (
              <AddItem
                restaurantId={restaurant.id}
                orderId={orderId}
                area={area}
                catalog={products.filter((x) => x.area === area)}
                items={items}
                onAdded={(item) => {
                  setItems((prev) => (prev.some((i) => i.id === item.id) ? prev : [...prev, item]));
                  show(item);
                }}
                onExisting={(id) => {
                  const item = items.find((i) => i.id === id);
                  if (item) show(item);
                }}
                onProductCreated={(np) => setProducts((prev) => [...prev, np])}
              />
            )}
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-4">
        {visible.length === 0 && (
          <p className="surface p-6 text-center text-sm text-muted-foreground">
            {filter === "pendientes" ? "No hay pendientes en esta área." : "No hay artículos en esta área."}
          </p>
        )}
        {visible.map((g) => {
          const isOpen = openSec === g.section;
          const rows = filter === "pendientes" ? g.items.filter((i) => i.status === "pendiente") : g.items;
          const id = `sec-${area}-${g.section}`.replace(/\s+/g, "-");
          return (
            <section key={g.section} id={`s-${id}`} className="surface" style={{ scrollMarginTop: "calc(var(--head) + 0.5rem)" }}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={id}
                onClick={() => clickSection(`s-${id}`, isOpen ? null : g.section)}
                className={`sticky z-10 flex min-h-[52px] w-full items-center gap-3 bg-card px-4 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${isOpen ? "rounded-t-2xl border-b border-border" : "rounded-2xl"}`}
                style={{ top: "calc(var(--head) + 0.5rem)" }}
              >
                <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{g.section}</span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  {g.pendientes > 0 && <Pill tone="down">{g.pendientes === 1 ? "1 pendiente" : `${g.pendientes} pendientes`}</Pill>}
                  {g.pedidos > 0 && <Pill tone="ref">{g.pedidos === 1 ? "1 pedido" : `${g.pedidos} pedidos`}</Pill>}
                  {g.pendientes === 0 && g.pedidos === 0 && <Pill tone="ok">Todo recibido</Pill>}
                </span>
                <span className="h-1 w-11 shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <span className="block h-full bg-ok" style={{ width: `${g.pct}%` }} />
                </span>
                <ChevronDown
                  strokeWidth={1.75}
                  className={`size-5 shrink-0 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`}
                />
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    id={id}
                    initial={reduce ? false : { height: 0 }}
                    animate={{ height: "auto" }}
                    exit={reduce ? { opacity: 0 } : { height: 0 }}
                    transition={reduce ? { duration: 0 } : { duration: 0.25, ease: "easeOut" }}
                    className="overflow-hidden rounded-b-2xl"
                  >
                    <ul>
                      {rows.map((i) => (
                        <ItemRow key={i.id} item={i} flash={flash === i.id} onToggle={canEdit(i.area) ? toggle : undefined} />
                      ))}
                    </ul>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          );
        })}
        <div className="flex items-center justify-center gap-4 text-xs text-muted-foreground">
          {[
            ["bg-down", "Falta pedir"],
            ["bg-ref", "En camino"],
            ["bg-ok", "Llegó"],
          ].map(([c, t]) => (
            <span key={t} className="flex items-center gap-1.5">
              <span className={`size-2 rounded-full ${c}`} aria-hidden />
              {t}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Orden de la barra del area: recibido, pedido, pendiente. */
const SEMAFORO = [
  { key: "recibido", fill: "bg-ok" },
  { key: "pedido", fill: "bg-ref" },
  { key: "pendiente", fill: "bg-down" },
] as const;

const TONES = {
  down: "bg-down/12 text-[color-mix(in_oklab,var(--down)_75%,black)]",
  ref: "bg-ref/15 text-[color-mix(in_oklab,var(--ref)_60%,black)]",
  ok: "bg-ok/12 text-[color-mix(in_oklab,var(--ok)_65%,black)]",
};

function Pill({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  // Ancho fijo: todas las pastillas miden igual y las barritas quedan alineadas en todas las areas.
  return <span className={`w-26 shrink-0 rounded-full py-0.5 text-center text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}
