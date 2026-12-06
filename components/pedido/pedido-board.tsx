"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useRealtime } from "@/lib/realtime";
import { learn, nextStatus, notArrived, progress, type HistRow, type OrderStatus } from "@/lib/reglas/pedido";
import { shiftWeek } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/client";
import type { Role } from "@/lib/tenant";
import { AddItem } from "./add-item";
import { CopyPending } from "./copy-pending";
import { EditItem } from "./edit-item";
import { ItemRow } from "./item-row";
import { NoLlego } from "./no-llego";
import { addToOrder, ensureOrder, type NewRow } from "./orden";
import { mergeItem } from "./merge";
import { groupSections } from "./sections";
import { Proveedores } from "./proveedores";
import { SubirPdf } from "./subir-pdf";
import { SugerirPedido } from "./sugerir-pedido";
import { TONES } from "./tones";
import { WeekSelect } from "./week-select";
import { AREAS, ITEM_SELECT, toItem, type Area, type Item, type Product, type Supplier } from "./types";

type Filter = "todo" | "pendientes";

export function PedidoBoard({
  restaurant,
  week,
  weeks,
  orderId: initialOrderId,
  prevItems: initialPrevItems,
  history,
  role,
  areas,
  initialItems,
  initialProducts,
  suppliers: initialSuppliers,
}: {
  restaurant: { id: string; name: string; slug: string };
  week: string;
  weeks: string[];
  orderId: string | null;
  // Semana anterior (pendiente o pedido): la usa "No llegó". El historial lo usa el aprendizaje (Subir pedido y Sugerir).
  prevItems: Item[];
  history: HistRow[];
  role: Role;
  areas: string[];
  initialItems: Item[];
  initialProducts: Product[];
  suppliers: Supplier[];
}) {
  const canEdit = (a: Area) => role === "dueno" || (role === "jefe" && areas.includes(a));
  // Fuera del dueño, cada quien ve solo el pedido de sus areas.
  const tabs = role === "dueno" ? AREAS : AREAS.filter((a) => areas.includes(a.key));
  const editable = tabs.map((t) => t.key).filter(canEdit);
  const [items, setItems] = useState(initialItems);
  const [prevItems, setPrevItems] = useState(initialPrevItems);
  const [products, setProducts] = useState(initialProducts);
  const [suppliers, setSuppliers] = useState(initialSuppliers);
  // Abre en la primera area propia; el dueño, en cocina.
  const [area, setArea] = useState<Area>(() => (role === "dueno" ? undefined : AREAS.find((a) => areas.includes(a.key))?.key) ?? "cocina");
  const [filter, setFilter] = useState<Filter>("todo");
  const [flash, setFlash] = useState<string | null>(null);
  // Renglón abierto para corregir o quitar. Sale de `items`: si alguien lo quita mientras tanto, el diálogo se cierra solo.
  const [editId, setEditId] = useState<string | null>(null);
  // Seccion abierta por area; sin clave = cerradas (salvo areas con una sola seccion).
  const [open, setOpen] = useState<Partial<Record<Area, string | null>>>({});
  const reduce = useReducedMotion();
  const itemsRef = useRef(items);
  const [orderId, setOrderId] = useState(initialOrderId);
  const orderIdRef = useRef(orderId);
  const looking = useRef<Promise<void> | null>(null);
  useEffect(() => {
    itemsRef.current = items;
    orderIdRef.current = orderId;
  });

  // El pedido de la semana se crea la primera vez que alguien agrega algo.
  const getOrderId = async () => {
    if (orderIdRef.current) return orderIdRef.current;
    const id = await ensureOrder(createClient(), restaurant.id, week);
    if (id) {
      orderIdRef.current = id;
      setOrderId(id);
      // Si otra persona ya creo el pedido, se trae lo que guardo antes de seguir.
      await resync();
    }
    return id;
  };
  const supplierName = (id: string | null) => suppliers.find((s) => s.id === id)?.name ?? null;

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
  const drop = (id: string) => setItems((prev) => prev.filter((i) => i.id !== id));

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
    // Sin filas (PGRST116): o alguien quitó el renglón desde otro dispositivo (ese borrado no llega en vivo: el filtro por
    // restaurante no aplica a los DELETE, solo se ve al volver a la app), o la base no dejó (RLS tampoco da error).
    // Si ya no existe se quita de la lista; si sigue ahí, cae al aviso de siempre.
    if (error?.code === "PGRST116") {
      const sigue = await createClient().from("order_items").select("id").eq("id", id).maybeSingle();
      if (!sigue.error && !sigue.data) {
        setItems((all) => all.filter((i) => i.id !== id));
        toast("Ese producto ya no está en el pedido.");
        return;
      }
    }
    if (error || !data) {
      // Revierte solo si la fila sigue en el estado que puso esta peticion (otro toque o evento ya pudo cambiarla).
      setItems((all) => all.map((i) => (i.id === id && i.status === status ? { ...i, status: prev.status } : i)));
      toast.error("No se pudo guardar. Intenta de nuevo.");
      return;
    }
    // Se adopta la hora del servidor de nuestro propio cambio (solo si la fila sigue en ese estado).
    setItems((all) => all.map((i) => (i.id === id && i.status === data.status ? { ...i, updated_at: data.updated_at } : i)));
  }, []);

  const markOrdered = async (ids: string[]) => {
    const { data, error } = await createClient()
      .from("order_items")
      .update({ status: "pedido" })
      .in("id", ids)
      .eq("status", "pendiente")
      .select("id, status, updated_at");
    if (error || !data) {
      toast.error("No se pudo guardar. Intenta de nuevo.");
      return false;
    }
    const rows = new Map(data.map((r) => [r.id, r]));
    setItems((all) => all.map((i) => (rows.has(i.id) ? { ...i, status: rows.get(i.id)!.status as OrderStatus, updated_at: rows.get(i.id)!.updated_at } : i)));
    return true;
  };

  // Al volver o reconectar: se relee el pedido y se concilia por updated_at (lo borrado mientras tanto desaparece).
  const resync = async () => {
    const db = createClient();
    // "No llegó" sale de la semana anterior: lo que se recibió mientras tanto deja de ofrecerse.
    void db
      .from("order_items")
      .select(`${ITEM_SELECT}, orders!inner(week_start)`)
      .eq("restaurant_id", restaurant.id)
      .eq("orders.week_start", shiftWeek(week, -1))
      .in("status", ["pendiente", "pedido"])
      .then(({ data }) => data && setPrevItems(data.map(toItem)));
    let current = orderIdRef.current;
    if (!current) {
      // Semana sin pedido: otra persona pudo crearlo mientras tanto (p. ej. Paco sube el PDF desde su celular).
      const { data: o } = await db.from("orders").select("id").eq("restaurant_id", restaurant.id).eq("week_start", week).maybeSingle();
      if (!o) return;
      current = orderIdRef.current = o.id;
      setOrderId(o.id);
    }
    const { data } = await db.from("order_items").select(ITEM_SELECT).eq("order_id", current);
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
    // Sin pedido aún: resync busca el de esta semana y trae sus renglones (una búsqueda a la vez, un PDF trae muchos eventos).
    if (!orderIdRef.current) {
      looking.current ??= resync().finally(() => {
        looking.current = null;
      });
      return;
    }
    if (row.order_id !== orderIdRef.current) return;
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

  const learned = useMemo(() => learn(history), [history]);
  const addRows = async (rows: NewRow[]) => {
    const id = await getOrderId();
    const added = id ? await addToOrder(createClient(), restaurant.id, id, rows) : null;
    if (!added) {
      toast.error("No se pudo guardar. Intenta de nuevo.");
      return false;
    }
    setItems((prev) => [...prev, ...added.filter((a) => !prev.some((i) => i.id === a.id))]);
    toast(!added.length ? "Ya estaba todo en el pedido" : added.length === 1 ? "Se agregó 1 producto" : `Se agregaron ${added.length} productos`);
    return true;
  };
  const missed = useMemo(() => notArrived(prevItems, items, area), [prevItems, items, area]);
  const passMissed = async (rows: Item[]) => {
    // Se relee el estado de los originales: lo ya recibido no se vuelve a pedir y se copia el estado de ahora.
    const { data: fresh } = await createClient().from("order_items").select("id, status").in("id", rows.map((r) => r.id));
    if (!fresh) return void toast.error("No se pudo guardar. Intenta de nuevo.");
    const now = new Map(fresh.map((f) => [f.id, f.status as OrderStatus]));
    const gone = (p: Item) => rows.some((r) => r.id === p.id) && !now.has(p.id);
    setPrevItems((prev) => prev.filter((p) => !gone(p)).map((p) => ({ ...p, status: now.get(p.id) ?? p.status })));
    const todo = rows.filter((r) => now.has(r.id) && now.get(r.id) !== "recibido");
    if (!todo.length) return void toast(rows.every((r) => now.get(r.id) === "recibido") ? "Eso ya llegó" : "Ya estaba en el pedido");
    const id = await getOrderId();
    const added = id
      ? await addToOrder(
          createClient(),
          restaurant.id,
          id,
          todo.map((r) => ({ product_id: r.product_id, qty: r.qty, unit: r.unit, status: now.get(r.id)!, from_week: shiftWeek(week, -1) })),
        )
      : null;
    if (!added) return void toast.error("No se pudo guardar. Intenta de nuevo.");
    if (!added.length) toast("Ya estaba en el pedido");
    setItems((prev) => [...prev, ...added.filter((a) => !prev.some((i) => i.id === a.id))]);
  };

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
      <div className="mb-3">
        <WeekSelect week={week} weeks={weeks} />
      </div>
      {/* Fijo solo áreas y avance: con semana y acciones medía ~490 de 812 px en iPhone y la lista quedaba apretada. */}
      <div ref={head} className="glass sticky top-2 z-20 grid gap-3 p-3">
        <Tabs value={area} onValueChange={(v) => setArea(v as Area)}>
          {/* h-auto: la variante trae h-8 y la pestaña activa se salia de la lista. Cada área es una tarjeta aparte (spec botones-color). */}
          <TabsList className="w-full items-stretch gap-2 bg-transparent p-0 group-data-horizontal/tabs:h-auto">
            {tabs.map((a) => {
              const ap = progress(items.filter((i) => i.area === a.key));
              const falta = ap.total - ap.pedido - ap.recibido;
              return (
                <TabsTrigger
                  key={a.key}
                  value={a.key}
                  className="group/area min-h-14 min-w-0 flex-col items-stretch gap-1.5 rounded-xl border-[1.5px] border-brand/35 bg-white px-3 py-2 shadow-xs hover:border-brand/60 hover:bg-cream/40 data-active:border-brand"
                >
                  <span className="flex items-center justify-between gap-1">
                    <span className="truncate">{a.label}</span>
                    {falta > 0 && <span className="shrink-0 rounded-full bg-down px-1.5 text-[11px] font-semibold tabular-nums text-white">{falta}</span>}
                  </span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-muted group-data-active/area:bg-white/25" aria-hidden>
                    <span className="block h-full bg-ok" style={{ width: `${ap.pct}%` }} />
                  </span>
                  <span className="text-left text-xs font-normal tabular-nums text-muted-foreground">{ap.pct}% recibido</span>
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
            className="h-2 overflow-hidden rounded-full bg-muted"
          >
            {/* Solo lo recibido, como las barritas de las tarjetas: con los 3 estados la barra salía llena junto a un 0 %. */}
            <span className="block h-full bg-ok" style={{ width: `${p.pct}%` }} />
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
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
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
          <CopyPending title={`Pedido ${restaurant.name} – ${label}`} items={pending} suppliers={suppliers} canEdit={canEdit(area)} onMarkOrdered={markOrdered} onOpen={resync} />
          {editable.length > 0 && (
            <Proveedores
              restaurantId={restaurant.id}
              suppliers={suppliers}
              products={products}
              areas={editable}
              onSuppliers={setSuppliers}
              onAssigned={(ids, supplierId) => {
                setProducts((prev) => prev.map((x) => (ids.includes(x.id) ? { ...x, supplier_id: supplierId } : x)));
                setItems((prev) => prev.map((i) => (ids.includes(i.product_id) ? { ...i, supplier_id: supplierId } : i)));
              }}
            />
          )}
          {canEdit(area) && (
            <SubirPdf
              key={area}
              restaurantId={restaurant.id}
              slug={restaurant.slug}
              getOrderId={getOrderId}
              week={week}
              area={area}
              learned={learned}
              catalog={products.filter((x) => x.area === area)}
              allProducts={products}
              items={items}
              onAdded={(added) => setItems((prev) => [...prev, ...added.filter((a) => !prev.some((i) => i.id === a.id))])}
            />
          )}
          {canEdit(area) && area !== "barra" && (
            <SugerirPedido area={area} learned={learned} catalog={products.filter((x) => x.area === area)} items={items} onAdd={addRows} />
          )}
          {canEdit(area) && (
            <AddItem
              restaurantId={restaurant.id}
              getOrderId={getOrderId}
              area={area}
              catalog={products.filter((x) => x.area === area)}
              items={items}
              onAdded={(item) => {
                setItems((prev) => (prev.some((i) => i.id === item.id) ? prev : [...prev, item]));
                show(item);
              }}
              onExisting={(id) => {
                const item = itemsRef.current.find((i) => i.id === id);
                if (item) show(item);
                else toast("Ya estaba en el pedido");
              }}
              onProductCreated={(np) => setProducts((prev) => [...prev, np])}
            />
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-4">
        {canEdit(area) && missed.length > 0 && <NoLlego rows={missed} onPass={passMissed} />}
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
                className={`tocable sticky z-10 flex min-h-[52px] w-full items-center gap-3 bg-card px-4 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${isOpen ? "rounded-t-2xl border-b border-border" : "rounded-2xl"}`}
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
                  className={`size-5 shrink-0 text-brand transition-transform ${isOpen ? "rotate-180" : ""}`}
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
                        <ItemRow key={i.id} item={i} supplier={supplierName(i.supplier_id)} flash={flash === i.id} onToggle={canEdit(i.area) ? toggle : undefined} onEdit={canEdit(i.area) ? setEditId : undefined} />
                      ))}
                    </ul>
                  </motion.div>
                )}
              </AnimatePresence>
            </section>
          );
        })}
      </div>
      <EditItem
        item={(editId && items.find((i) => i.id === editId)) || null}
        onClose={() => setEditId(null)}
        onSaved={(id, cambio) => {
          patch(id, (i) => mergeItem(i, { ...i, ...cambio }));
          setEditId((abierto) => (abierto === id ? null : abierto));
        }}
        onRemoved={drop}
      />
    </div>
  );
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** Leyenda del area en el orden del flujo: pendiente, pedido, recibido. Mismas palabras que cada artículo. */
const SEMAFORO = [
  { key: "pendiente", fill: "bg-down" },
  { key: "pedido", fill: "bg-ref" },
  { key: "recibido", fill: "bg-ok" },
] as const;

function Pill({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  // Ancho fijo: todas las pastillas miden igual y las barritas quedan alineadas en todas las areas.
  return <span className={`w-26 shrink-0 rounded-full py-0.5 text-center text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}
