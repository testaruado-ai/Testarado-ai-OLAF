"use client";

import { memo, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Switch } from "@base-ui/react/switch";
import { ClipboardCopy, Minus, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { money, num } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { fold, menuText, mergeServer, prices, summarizeWines, wineTone, type WineTone } from "./catalog";
import { COLORS } from "./order-text";
import type { Wine } from "./types";

const DASH = <span className="text-muted-foreground">—</span>;

const TONES: { tone: WineTone; title: string; fill: string; text: string }[] = [
  { tone: "down", title: "Sin botellas", fill: "bg-down", text: "text-[color-mix(in_oklab,var(--down)_75%,black)]" },
  { tone: "ref", title: "Precio a revisar", fill: "bg-ref", text: "text-[color-mix(in_oklab,var(--ref)_60%,black)]" },
  { tone: "ok", title: "Listos", fill: "bg-ok", text: "text-[color-mix(in_oklab,var(--ok)_65%,black)]" },
];
const FILL = Object.fromEntries(TONES.map((t) => [t.tone, t.fill]));

const detail = (w: Wine) => [w.winery, w.denomination, w.abv != null ? `${num(w.abv)}%` : null, w.vintage].filter(Boolean).join(" · ");

const btn =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-border bg-white outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40";

/** Botellas enteras: sin permiso solo se ve el numero. */
const Stepper = memo(function Stepper({ w, canEdit, onStock }: { w: Wine; canEdit: boolean; onStock: (id: string, stock: number) => void }) {
  if (!canEdit) return <span className="tabular-nums">{num(w.stock)}</span>;
  return (
    <div className="inline-flex items-center gap-1">
      <button type="button" className={btn} disabled={w.stock <= 0} aria-label={`Quitar una botella de ${w.name}`} onClick={() => onStock(w.id, Math.max(0, w.stock - 1))}>
        <Minus className="size-4" strokeWidth={1.75} aria-hidden />
      </button>
      <span className="min-w-8 text-center text-[15px] font-medium tabular-nums">{num(w.stock)}</span>
      <button type="button" className={btn} aria-label={`Sumar una botella de ${w.name}`} onClick={() => onStock(w.id, w.stock + 1)}>
        <Plus className="size-4" strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  );
});

/** Interruptor "En carta" (area tocable de 44 px); `label` pone el texto al lado (celular). */
const OnList = memo(function OnList({ w, canEdit, label, onList }: { w: Wine; canEdit: boolean; label?: boolean; onList: (id: string, on: boolean) => void }) {
  if (!canEdit) return <span>{w.on_list ? "En carta" : "Fuera de carta"}</span>;
  return (
    <label className={cn("inline-flex min-h-11 items-center gap-2", !label && "min-w-11 justify-center")}>
      {label && <span className="text-sm">En carta</span>}
      <Switch.Root
        checked={w.on_list}
        onCheckedChange={(on) => onList(w.id, on)}
        aria-label={`En carta: ${w.name}`}
        className="inline-flex h-[31px] w-[51px] shrink-0 items-center rounded-full bg-foreground/10 p-[2px] ring-1 ring-inset ring-foreground/20 outline-none transition-colors duration-200 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring/50 motion-reduce:transition-none data-[checked]:bg-ok data-[checked]:ring-0"
      >
        {/* Medidas de iOS: riel 51x31, perilla 27 */}
        <Switch.Thumb className="block size-[27px] rounded-full bg-white shadow-[0_3px_8px_rgba(0,0,0,0.15),0_3px_1px_rgba(0,0,0,0.06)] transition-transform duration-200 ease-out motion-reduce:transition-none data-[checked]:translate-x-5" />
      </Switch.Root>
    </label>
  );
});

/** Lineas de estado: en la tarjeta van despues de los controles para no moverlos bajo el dedo. */
function Status({ w, step }: { w: Wine; step: number }) {
  return (
    <>
      {wineTone(w, step) === "down" && <div className="text-xs text-[color-mix(in_oklab,var(--down)_75%,black)]">En carta sin botellas</div>}
      {!w.on_list && <div className="text-xs text-muted-foreground">Fuera de carta</div>}
    </>
  );
}

/** Nombre con punto de tono, NUEVO y, en la tabla, lineas de estado. */
function WineHead({ w, step, onUse, busy, status }: { w: Wine; step: number; onUse?: (w: Wine) => void; busy: boolean; status?: boolean }) {
  const tone = wineTone(w, step);
  const p = prices(w, step);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {tone && <span className={cn("size-2 shrink-0 rounded-full", FILL[tone])} aria-hidden />}
        <span className="font-medium text-foreground">{w.name}</span>
        {w.is_new && <Badge className="bg-primary/10 text-primary">NUEVO</Badge>}
      </div>
      <div className="text-xs text-muted-foreground">{detail(w)}</div>
      {p.mismatch && p.formula != null && (
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-[color-mix(in_oklab,var(--ref)_60%,black)]">
          Fórmula da {money(p.formula)}
          {onUse && (
            <button
              type="button"
              disabled={busy}
              aria-label={`Usar ${money(p.formula)} como precio de carta de ${w.name}`}
              onClick={() => onUse(w)}
              className="inline-flex min-h-11 items-center rounded-full border border-ref/40 px-3 text-xs font-medium text-[color-mix(in_oklab,var(--ref)_60%,black)] outline-none transition-colors hover:bg-ref/10 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40"
            >
              Usar {money(p.formula)}
            </button>
          )}
        </div>
      )}
      {status && <Status w={w} step={step} />}
    </>
  );
}

export function WineTable({ wines, step, canEdit, isOwner }: { wines: Wine[]; step: number; canEdit: boolean; isOwner: boolean }) {
  const router = useRouter();
  const [list, setList] = useState(wines);
  const saved = useRef(new Map(wines.map((w) => [w.id, w.stock])));
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const inflight = useRef(new Set<string>()); // guardados en vuelo: tambien cuentan como pendientes
  const latest = useRef(list);
  useEffect(() => {
    latest.current = list;
  });
  // La pestaña sigue montada: si llegan `wines` nuevos (p. ej. recepcion de un pedido), se resincroniza salvo lo que aun se guarda.
  useEffect(() => {
    const pending = new Set([...timers.current.keys(), ...inflight.current]);
    for (const w of wines) if (!pending.has(w.id)) saved.current.set(w.id, w.stock);
    setList((l) => mergeServer(wines, l, pending));
  }, [wines]);
  const setField = (id: string, patch: Partial<Wine>) => setList((l) => l.map((w) => (w.id === id ? { ...w, ...patch } : w)));

  async function persist(id: string) {
    timers.current.delete(id);
    if (inflight.current.has(id)) {
      // Un guardado sigue en vuelo: se escribe despues, con la base ya actualizada.
      timers.current.set(id, setTimeout(() => persist(id), 600));
      return;
    }
    const stock = latest.current.find((w) => w.id === id)?.stock;
    if (stock === undefined) return;
    inflight.current.add(id);
    // Compare-and-set: solo escribe si el servidor sigue con el ultimo valor leido (no pisa botellas recibidas en otro lado).
    const { data, error } = await createClient().from("wines").update({ stock }).eq("id", id).eq("stock", saved.current.get(id) ?? stock).select("id");
    inflight.current.delete(id);
    if (error || !data?.length) {
      setField(id, { stock: saved.current.get(id) ?? stock });
      toast.error(error ? "No se pudo guardar. Intenta de nuevo." : "Las botellas cambiaron en otro lado. Revisa el número.");
      if (!error) router.refresh(); // trae el valor real
      return;
    }
    saved.current.set(id, stock);
    router.refresh(); // datos del servidor y cache del router al dia
  }

  // Al salir (desmontar, cerrar u ocultar la pestaña) se guarda ya lo pendiente en vez de tirarlo.
  const flush = useEffectEvent(() =>
    timers.current.forEach((t, id) => {
      if (inflight.current.has(id)) return; // su timer lo escribe cuando termine el guardado en vuelo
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

  function changeStock(id: string, stock: number) {
    setField(id, { stock });
    clearTimeout(timers.current.get(id));
    timers.current.set(id, setTimeout(() => persist(id), 600));
  }

  async function changeOnList(id: string, on: boolean) {
    setField(id, { on_list: on });
    const { error } = await createClient().from("wines").update({ on_list: on }).eq("id", id);
    if (error) {
      setField(id, { on_list: !on });
      toast.error("No se pudo guardar. Intenta de nuevo.");
      return;
    }
    router.refresh();
  }

  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const setPrice = async (id: string, price: number | null) => {
    setField(id, { bottle_price_override: price });
    const { error } = await createClient().from("wines").update({ bottle_price_override: price }).eq("id", id);
    return !error;
  };
  async function applyFormula(w: Wine) {
    const formula = prices(w, step).formula;
    if (formula == null) return;
    const prev = w.bottle_price_override;
    setSaving((s) => new Set(s).add(w.id));
    const ok = await setPrice(w.id, null);
    setSaving((s) => {
      const n = new Set(s);
      n.delete(w.id);
      return n;
    });
    if (!ok) {
      setField(w.id, { bottle_price_override: prev });
      toast.error("No se pudo guardar. Intenta de nuevo.");
      return;
    }
    router.refresh();
    toast(`Precio de carta: ${money(formula)}`, {
      duration: 10_000,
      description: w.name,
      action: {
        label: "Deshacer",
        onClick: async () => {
          if (!(await setPrice(w.id, prev))) {
            setField(w.id, { bottle_price_override: null });
            toast.error("No se pudo deshacer.");
            return;
          }
          router.refresh();
        },
      },
    });
  }

  // Callbacks estables para que memo salte las filas que no cambian.
  const stockRef = useRef(changeStock);
  const listRef = useRef(changeOnList);
  useEffect(() => {
    stockRef.current = changeStock;
    listRef.current = changeOnList;
  });
  const onStock = useCallback((id: string, stock: number) => stockRef.current(id, stock), []);
  const onList = useCallback((id: string, on: boolean) => listRef.current(id, on), []);

  const [color, setColor] = useState("todos");
  const [q, setQ] = useState("");
  const byColor = useMemo(() => (color === "todos" ? list : list.filter((w) => w.color === color)), [list, color]);
  const shown = useMemo(() => {
    const n = fold(q.trim());
    return n ? byColor.filter((w) => fold(`${w.name} ${w.winery ?? ""}`).includes(n)) : byColor;
  }, [byColor, q]);
  const summary = summarizeWines(byColor, step);
  const filters = [
    { key: "todos", label: "Todos", count: list.length },
    ...COLORS.map((c) => ({ key: c.key as string, label: c.label, count: list.filter((w) => w.color === c.key).length })).filter((f) => f.count),
  ];

  async function copy() {
    try {
      await navigator.clipboard.writeText(menuText(list, step)); // toda la carta: el punto de venta la necesita completa
      toast.success("Carta copiada");
    } catch {
      toast.error("No se pudo copiar.");
    }
  }

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-3 gap-2">
        {TONES.map(({ tone, title, fill, text }) => (
          <div key={tone} className="surface p-3">
            <p className={`font-display text-2xl tabular-nums ${text}`}>{summary[tone]}</p>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={`size-2 shrink-0 rounded-full ${fill}`} aria-hidden />
              {title}
            </p>
          </div>
        ))}
      </div>

      <div className="glass grid gap-3 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          <Input className="h-11 pl-9" type="search" placeholder="Buscar vino o bodega" aria-label="Buscar vino" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <ToggleGroup
          value={[color]}
          onValueChange={(v) => v[0] && setColor(v[0])}
          variant="outline"
          aria-label="Color"
          className="w-full flex-wrap sm:w-auto sm:justify-self-start"
        >
          {filters.map((f) => (
            <ToggleGroupItem key={f.key} value={f.key} className="min-h-11 px-3">
              {f.label} <span className="tabular-nums text-muted-foreground">{f.count}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button variant="outline" className="min-h-11 w-full sm:w-auto sm:justify-self-start" onClick={copy}>
          <ClipboardCopy strokeWidth={1.75} aria-hidden />
          Copiar carta para el punto de venta
        </Button>
      </div>

      {shown.length === 0 ? (
        <p className="surface p-6 text-center text-sm text-muted-foreground">Sin vinos que mostrar</p>
      ) : (
        <>
          <ul className="space-y-2 lg:hidden">
            {shown.map((w) => {
              const p = prices(w, step);
              return (
                <li key={w.id} className={cn("surface p-4", !w.on_list && "opacity-70")}>
                  <WineHead w={w} step={step} onUse={isOwner ? applyFormula : undefined} busy={saving.has(w.id)} />
                  <div className="mt-2 flex items-baseline justify-between gap-3">
                    <span className="font-display text-xl tabular-nums">{p.menu != null ? money(p.menu) : "—"}</span>
                    <span className="text-right text-xs text-muted-foreground tabular-nums">
                      <span className="block">Copa {w.glass_price != null ? money(w.glass_price) : "—"}</span>
                      <span className="block">{w.cost != null ? `Costo ${money(w.cost)}` : "Sin costo"}</span>
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm">Botellas</span>
                      <Stepper w={w} canEdit={canEdit} onStock={onStock} />
                    </div>
                    <OnList w={w} canEdit={canEdit} label onList={onList} />
                  </div>
                  <Status w={w} step={step} />
                </li>
              );
            })}
          </ul>

          <div className="surface hidden lg:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Vino</TableHead>
                  <TableHead className="text-right">Carta</TableHead>
                  <TableHead className="text-right">Copa</TableHead>
                  <TableHead className="text-right">Botellas</TableHead>
                  <TableHead className="pr-4 text-right">En carta</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((w) => {
                  const p = prices(w, step);
                  return (
                    <TableRow key={w.id} className={cn(!w.on_list && "opacity-70")}>
                      <TableCell className="py-3 pl-4 whitespace-normal">
                        <WineHead w={w} step={step} onUse={isOwner ? applyFormula : undefined} busy={saving.has(w.id)} status />
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {p.menu != null ? money(p.menu) : DASH}
                        <div className="text-xs font-normal text-muted-foreground">{w.cost != null ? `Costo ${money(w.cost)}` : "Sin costo"}</div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{w.glass_price != null ? money(w.glass_price) : DASH}</TableCell>
                      <TableCell className="text-right"><Stepper w={w} canEdit={canEdit} onStock={onStock} /></TableCell>
                      <TableCell className="pr-4 text-right"><OnList w={w} canEdit={canEdit} onList={onList} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
