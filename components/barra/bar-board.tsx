"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ensureOrder } from "@/components/pedido/orden";
import { useRealtime } from "@/lib/realtime";
import { createClient } from "@/lib/supabase/client";
import { diaLaboral } from "@/lib/reglas/asistencia";
import { weekStart } from "@/lib/reglas/semana";
import type { OrderStatus } from "@/lib/reglas/pedido";
import { summarize, tone, type BarProduct, type Count } from "./board";
import { CountRow } from "./count-row";
import { seccionesBarra } from "./producto";
import { ProductoDialog } from "./producto-dialog";
import { SuggestedDialog } from "./suggested-dialog";

type Filter = "todo" | "bajo" | "sincontar";

const TILES = [
  { key: "down", title: "Bajo mínimo", fill: "bg-down", text: "text-[color-mix(in_oklab,var(--down)_75%,black)]" },
  { key: "ref", title: "En el pedido", fill: "bg-ref", text: "text-[color-mix(in_oklab,var(--ref)_60%,black)]" },
  { key: "ok", title: "Bien", fill: "bg-ok", text: "text-[color-mix(in_oklab,var(--ok)_65%,black)]" },
] as const;

const TONES = {
  down: "bg-down/12 text-[color-mix(in_oklab,var(--down)_75%,black)]",
  ref: "bg-ref/15 text-[color-mix(in_oklab,var(--ref)_60%,black)]",
  ok: "bg-ok/12 text-[color-mix(in_oklab,var(--ok)_65%,black)]",
};

function Pill({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
  // Ancho fijo: todas las pastillas miden igual y las barritas quedan alineadas en todas las secciones.
  return <span className={`w-26 shrink-0 rounded-full py-0.5 text-center text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}

export function BarBoard({ restaurantId, userId, timezone, canEdit, products, inOrder: inOrderIds }: {
  restaurantId: string;
  userId: string;
  timezone: string;
  canEdit: boolean;
  products: BarProduct[];
  /** [product_id, estado] del pedido mas reciente. */
  inOrder: [string, OrderStatus][];
}) {
  const [counts, setCounts] = useState(() => new Map(products.map((p) => [p.id, p.count])));
  const [unsaved, setUnsaved] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("todo");
  const [open, setOpen] = useState<string | null>(null);
  // `editing` se conserva al cerrar: el titulo no cambia durante la animacion de salida.
  const [editing, setEditing] = useState<BarProduct | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [inOrder, setInOrder] = useState(() => new Map(inOrderIds));
  const [week, setWeek] = useState(() => weekStart(new Date(), timezone));
  // Filas tocadas en esta vista: no salen de un filtro hasta que cambie, para que el siguiente toque no caiga en otro producto.
  const [stay, setStay] = useState<Set<string>>(new Set());
  const reduce = useReducedMotion();
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const latest = useRef(counts);
  useEffect(() => {
    latest.current = counts;
  });
  // Fecha del conteo vigente de cada producto: un conteo en vivo solo gana si no es mas viejo.
  const [countedOn, setCountedOn] = useState(() => new Map(products.map((p) => [p.id, p.counted_on ?? ""])));
  const countedRef = useRef(countedOn);
  useEffect(() => {
    countedRef.current = countedOn;
  });

  // La barra fija mide lo que mida y las secciones se anclan justo debajo.
  const head = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = head.current;
    if (!el) return;
    const ro = new ResizeObserver(() => el.parentElement?.style.setProperty("--head", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Al salir (desmontar, cerrar u ocultar la pestaña) se guarda ya lo pendiente en vez de tirarlo.
  const flush = useEffectEvent(() =>
    timers.current.forEach((t, id) => {
      clearTimeout(t);
      void persist(id);
    }),
  );
  useEffect(() => {
    const onHide = (e: Event) => {
      if (e.type === "pagehide" || document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, []);

  // Lo que este usuario esta editando o no pudo guardar no se pisa con lo de la base.
  const keep = (id: string) => timers.current.has(id) || unsaved.has(id);

  useRealtime(
    "inventory_counts",
    restaurantId,
    (payload) => {
      if (payload.eventType !== "INSERT") return;
      const r = payload.new;
      if (r.counted_by === userId || keep(r.product_id) || r.counted_on < (countedRef.current.get(r.product_id) ?? "")) return;
      setCountedOn((m) => new Map(m).set(r.product_id, r.counted_on));
      setCounts((m) => new Map(m).set(r.product_id, { bottles: Number(r.bottles), points: Number(r.points) }));
    },
    // Al volver o reconectar: se reemplaza con el ultimo conteo de la base (misma lectura que la pagina).
    async () => {
      const { data } = await createClient()
        .from("inventory_counts")
        .select("product_id, bottles, points, counted_on, products!inner(area)")
        .eq("restaurant_id", restaurantId)
        .eq("products.area", "barra")
        .order("counted_on", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(1000);
      setWeek(weekStart(new Date(), timezone));
      if (!data) return;
      const fresh = new Map<string, Count>();
      const days = new Map<string, string>();
      for (const c of data)
        if (!fresh.has(c.product_id)) {
          fresh.set(c.product_id, { bottles: Number(c.bottles), points: Number(c.points) });
          days.set(c.product_id, c.counted_on);
        }
      setCountedOn((m) => new Map([...m, ...days]));
      setCounts((m) => new Map(products.map((p) => [p.id, keep(p.id) ? (m.get(p.id) ?? null) : (fresh.get(p.id) ?? null)])));
    },
  );

  async function persist(id: string) {
    timers.current.delete(id);
    const c = latest.current.get(id);
    if (!c) return;
    const day = diaLaboral(Date.now(), timezone);
    const { error } = await createClient()
      .from("inventory_counts")
      .insert({ restaurant_id: restaurantId, product_id: id, counted_on: day, bottles: c.bottles, points: c.points });
    if (error) {
      setUnsaved((s) => new Set(s).add(id));
      toast.error("No se pudo guardar el conteo. Intenta de nuevo.");
      return;
    }
    setCountedOn((m) => new Map(m).set(id, day));
    if (!timers.current.has(id)) {
      setUnsaved((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
    }
  }

  function change(id: string, c: Count) {
    setStay((s) => (s.has(id) ? s : new Set(s).add(id)));
    setCounts((m) => new Map(m).set(id, c));
    setUnsaved((s) => new Set(s).add(id));
    clearTimeout(timers.current.get(id));
    timers.current.set(id, setTimeout(() => persist(id), 600));
  }

  // Callback estable para que memo(CountRow) salte las filas que no cambian.
  const changeRef = useRef(change);
  useEffect(() => {
    changeRef.current = change;
  });
  const onChange = useCallback((id: string, c: Count) => changeRef.current(id, c), []);
  const onEdit = useCallback((p: BarProduct) => {
    setEditing(p);
    setEditOpen(true);
  }, []);

  const sum = useMemo(() => summarize(products, counts, inOrder, countedOn, week), [products, counts, inOrder, countedOn, week]);

  const sections = useMemo(() => {
    const term = q.trim().toLocaleLowerCase("es");
    const map = new Map<string, { all: BarProduct[]; list: BarProduct[] }>();
    for (const p of products) {
      const g = map.get(p.section) ?? { all: [], list: [] };
      map.set(p.section, g);
      g.all.push(p);
      if (term && !p.name.toLocaleLowerCase("es").includes(term)) continue;
      const stays = stay.has(p.id);
      if (!stays && filter === "bajo" && tone(p, counts.get(p.id) ?? null, inOrder.has(p.id)) !== "down") continue;
      if (!stays && filter === "sincontar" && (countedOn.get(p.id) ?? "") >= week) continue;
      g.list.push(p);
    }
    return [...map]
      .filter(([, g]) => g.list.length > 0)
      .map(([title, g]) => ({ title, list: g.list, sum: summarize(g.all, counts, inOrder, countedOn, week) }));
  }, [products, q, filter, stay, counts, inOrder, countedOn, week]);
  // Con busqueda o filtro activos todas las secciones que coinciden se ven abiertas.
  const forced = q.trim() !== "" || filter !== "todo";

  // Safari no ancla el scroll: al colapsarse una seccion larga por encima, la tocada se va fuera de pantalla.
  const clickSection = (secId: string, next: string | null) => {
    setOpen(next);
    setTimeout(() => {
      const el = document.getElementById(secId);
      if (el && head.current && el.getBoundingClientRect().top < head.current.getBoundingClientRect().bottom) {
        el.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
      }
    }, 260);
  };

  async function addSuggested(): Promise<boolean> {
    try {
      const supabase = createClient();
      const todo = sum.addable;
      const { data: order } = await supabase.from("orders").select("id").eq("restaurant_id", restaurantId).order("week_start", { ascending: false }).limit(1).maybeSingle();
      const orderId = order?.id ?? (await ensureOrder(supabase, restaurantId, weekStart(new Date(), timezone)));
      if (!orderId) throw new Error("sin pedido");
      const { data: existing, error: e1 } = await supabase.from("order_items").select("product_id, status").eq("order_id", orderId);
      if (e1) throw e1;
      const has = new Map((existing ?? []).map((i) => [i.product_id, i.status as OrderStatus]));
      const rows = todo
        .filter((x) => !has.has(x.p.id))
        .map((x) => ({ restaurant_id: restaurantId, order_id: orderId, product_id: x.p.id, qty: x.qty, unit: x.p.purchase_unit ?? x.p.unit, status: "pendiente" }));
      if (rows.length === 0) {
        setInOrder((o) => new Map([...o, ...has]));
        toast("Nada que agregar");
        return true;
      }
      const { error } = await supabase.from("order_items").insert(rows);
      if (error) throw error;
      setInOrder((o) => new Map([...o, ...has, ...rows.map((r): [string, OrderStatus] => [r.product_id, "pendiente"])]));
      toast.success(`Se agregaron ${rows.length} ${rows.length === 1 ? "producto" : "productos"} al pedido`);
      return true;
    } catch {
      toast.error("No se pudo agregar al pedido. Intenta de nuevo.");
      return false;
    }
  }

  const pct = sum.total ? Math.round((sum.counted / sum.total) * 100) : 0;
  // h-auto + whitespace-normal: con letra grande del celular el texto baja de línea en vez de salirse del botón.
  const opt = "h-auto min-h-11 min-w-0 flex-1 whitespace-normal px-2 py-1 leading-tight sm:flex-none sm:px-3";

  return (
    <div className="grid gap-5" style={{ "--head": "7rem" } as React.CSSProperties}>
      <div className="grid grid-cols-3 gap-2">
        {TILES.map(({ key, title, fill, text }) => (
          <div key={key} className="surface p-3">
            <p className={`font-display text-2xl tabular-nums ${text}`}>{sum[key]}</p>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={`size-2 shrink-0 rounded-full ${fill}`} aria-hidden />
              {title}
            </p>
          </div>
        ))}
      </div>
      <div className="surface grid gap-1.5 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-medium">Conteo de esta semana</p>
          <p className="text-sm tabular-nums text-muted-foreground">{sum.counted} de {sum.total}</p>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full bg-ok" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div ref={head} className="glass sticky top-2 z-20 grid gap-3 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          <Input className="h-11 pl-9" type="search" placeholder="Buscar producto" aria-label="Buscar producto" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ToggleGroup value={[filter]} onValueChange={(v) => {
            if (!v[0]) return;
            setFilter(v[0] as Filter);
            setStay(new Set());
          }} variant="outline" aria-label="Filtro" className="w-full sm:w-auto">
            <ToggleGroupItem value="todo" className={opt}>Todo</ToggleGroupItem>
            <ToggleGroupItem value="bajo" className={opt}>Bajo mínimo {sum.down}</ToggleGroupItem>
            <ToggleGroupItem value="sincontar" className={opt}>Sin contar {sum.total - sum.counted}</ToggleGroupItem>
          </ToggleGroup>
          {canEdit && <SuggestedDialog items={sum.addable} onConfirm={addSuggested} />}
        </div>
      </div>
      {sections.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Sin productos que mostrar</p>}
      {sections.map(({ title, list, sum: g }) => {
        const isOpen = forced || open === title;
        const id = `sec-${title}`.replace(/\s+/g, "-");
        return (
          <section key={title} id={`s-${id}`} className="surface" style={{ scrollMarginTop: "calc(var(--head) + 0.5rem)" }}>
            <h2 className="sticky z-10" style={{ top: "calc(var(--head) + 0.5rem)" }}>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={id}
                onClick={() => clickSection(`s-${id}`, open === title ? null : title)}
                // 60 px caben dos pastillas: el encabezado no crece (ni empuja los renglones) cuando una seccion cambia de color
                className={`tocable flex min-h-[60px] w-full items-center gap-3 bg-card px-4 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${isOpen ? "rounded-t-2xl border-b border-border" : "rounded-2xl"}`}
              >
                <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{title}</span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  {g.down > 0 && <Pill tone="down">{g.down === 1 ? "1 bajo" : `${g.down} bajos`}</Pill>}
                  {g.ref > 0 && <Pill tone="ref">{g.ref} en pedido</Pill>}
                  {g.down === 0 && g.ref === 0 && <Pill tone="ok">Todo bien</Pill>}
                </span>
                <span className="h-1 w-11 shrink-0 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <span className="block h-full bg-ok" style={{ width: `${Math.round((g.counted / g.total) * 100)}%` }} />
                </span>
                <ChevronDown strokeWidth={1.75} className={`size-5 shrink-0 text-brand transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
              </button>
            </h2>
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
                    {list.map((p) => (
                      <CountRow
                        key={p.id}
                        product={p}
                        count={counts.get(p.id) ?? null}
                        unsaved={unsaved.has(p.id)}
                        canEdit={canEdit}
                        tone={tone(p, counts.get(p.id) ?? null, inOrder.has(p.id))}
                        counted={(countedOn.get(p.id) ?? "") >= week}
                        orderStatus={inOrder.get(p.id) ?? null}
                        onChange={onChange}
                        onEdit={canEdit ? onEdit : null}
                      />
                    ))}
                  </ul>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        );
      })}
      {canEdit && (
        <ProductoDialog
          restaurantId={restaurantId}
          sections={seccionesBarra(products)}
          product={editing}
          names={products.filter((p) => p.id !== editing?.id).map((p) => p.name)}
          nextSort={Math.max(0, ...products.map((p) => p.sort)) + 1}
          open={editOpen}
          onOpenChange={setEditOpen}
        />
      )}
    </div>
  );
}
