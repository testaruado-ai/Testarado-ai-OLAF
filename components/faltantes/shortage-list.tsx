"use client";

import { useEffect, useRef, useState } from "react";
import { Check, CheckCheck, ChevronDown, ClipboardCheck, Hourglass, PackageCheck, Truck } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useRealtime } from "@/lib/realtime";
import { createClient } from "@/lib/supabase/client";
import { mergeItem } from "../pedido/merge";
import { ago, boardView, isStale, type AreaFilter } from "./board";
import { CaptureForm, ReportDialog } from "./capture-form";
import { AREAS, SHORTAGE_SELECT, toShortage, type Area, type CatalogProduct, type Shortage, type Status } from "./types";

const GROUPS: { status: Status; title: string; empty: string; Icon: typeof Check; fill: string; text: string }[] = [
  { status: "capturado", title: "Por aprobar", empty: "Sin faltantes por aprobar", Icon: Hourglass, fill: "bg-down", text: "text-[color-mix(in_oklab,var(--down)_75%,black)]" },
  { status: "aprobado", title: "Por comprar", empty: "Nada por comprar", Icon: ClipboardCheck, fill: "bg-ref", text: "text-[color-mix(in_oklab,var(--ref)_60%,black)]" },
  { status: "pedido", title: "Pedidos, por llegar", empty: "Nada pedido sin llegar", Icon: Truck, fill: "bg-up", text: "text-[color-mix(in_oklab,var(--up)_75%,black)]" },
  { status: "resuelto", title: "Ya llegaron", empty: "Nada llegó en la última semana", Icon: PackageCheck, fill: "bg-ok", text: "text-[color-mix(in_oklab,var(--ok)_65%,black)]" },
];

type Role = "dueno" | "jefe" | "personal";

export function ShortageList({
  restaurantId,
  userId,
  role,
  areas,
  initial,
  catalog,
  names,
}: {
  restaurantId: string;
  userId: string;
  role: Role;
  areas: Area[];
  initial: Shortage[];
  catalog: CatalogProduct[];
  names: Record<string, string>;
}) {
  const [rows, setRows] = useState(initial);
  const reduce = useReducedMotion();
  const ref = useRef(rows);
  useEffect(() => {
    ref.current = rows;
  });

  const upsert = (s: Shortage) =>
    setRows((prev) => (prev.some((r) => r.id === s.id) ? prev.map((r) => (r.id === s.id ? mergeItem(r, s) : r)) : [s, ...prev]));

  // Al volver o reconectar: misma lectura que la pagina, conciliada por updated_at.
  const resync = async () => {
    const { data } = await createClient()
      .from("shortages")
      .select(SHORTAGE_SELECT)
      .eq("restaurant_id", restaurantId)
      .order("created_at", { ascending: false })
      .limit(300);
    if (!data) return;
    setRows((prev) => {
      const local = new Map(prev.map((r) => [r.id, r]));
      return data.map(toShortage).map((s) => {
        const l = local.get(s.id);
        return l ? mergeItem(l, s) : s;
      });
    });
  };

  useRealtime(
    "shortages",
    restaurantId,
    (payload) => {
      if (payload.eventType === "DELETE") setRows((prev) => prev.filter((r) => r.id !== payload.old.id));
      else upsert(toShortage(payload.new));
    },
    resync,
  );

  const canApprove = (s: Shortage) => role === "dueno" || (role === "jefe" && areas.includes(s.area));
  const visible = (s: Shortage) => s.created_by === userId || (role !== "personal" && (role === "dueno" || areas.includes(s.area)));
  const [weekAgo] = useState(() => Date.now() - 7 * 864e5); // shortcut: se fija al montar, basta para una sesion
  const [now, setNow] = useState(() => Date.now()); // avanza para que la senal de 2 h funcione en una pantalla que queda abierta
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const [filter, setFilter] = useState<AreaFilter>("todas");
  const [open, setOpen] = useState<Record<Status, boolean>>({ capturado: true, aprobado: false, pedido: false, resuelto: false });

  async function move(id: string, status: Status) {
    const prev = ref.current.find((r) => r.id === id);
    if (!prev) return;
    setRows((all) => all.map((r) => (r.id === id ? { ...r, status } : r)));
    const { data, error } = await createClient().from("shortages").update({ status }).eq("id", id).select("*").single();
    if (error || !data) {
      setRows((all) => all.map((r) => (r.id === id && r.status === status ? prev : r)));
      toast.error("No se pudo guardar. Intenta de nuevo.");
      return;
    }
    upsert(toShortage(data));
  }

  const { lists, areaCounts } = boardView(rows.filter(visible), filter, weekAgo);
  const myAreas = AREAS.filter((a) => areas.includes(a.key));
  const formProps = {
    restaurantId,
    // Sala no tiene área propia aquí: sin esto el formulario salía sin área y nunca guardaba. La base deja reportar a cualquier miembro.
    areas: areas.length ? areas : AREAS.map((a) => a.key),
    catalog,
    onAdded: (s: Shortage) => {
      upsert(s);
      setFilter((f) => (f !== "todas" && f !== s.area ? "todas" : f));
      setOpen((o) => ({ ...o, capturado: true }));
    },
  };

  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:hidden">
        {GROUPS.map(({ status, title, fill, text }) => (
          <div key={status} className="surface p-3">
            <p className={`font-display text-2xl tabular-nums ${text}`}>{lists[status].length}</p>
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={`size-2 shrink-0 rounded-full ${fill}`} aria-hidden />
              {title}
            </p>
          </div>
        ))}
      </div>
      <div className="hidden lg:block">
        <CaptureForm layout="row" {...formProps} />
      </div>
      <div className={`flex flex-wrap items-center justify-between gap-2 ${myAreas.length < 2 ? "lg:hidden" : ""}`}>
        {myAreas.length >= 2 && (
          <ToggleGroup
            value={[filter]}
            onValueChange={(v) => v[0] && setFilter(v[0] as AreaFilter)}
            variant="outline"
            aria-label="Área"
            className="w-full sm:w-auto"
          >
            {[{ key: "todas" as const, label: "Todas" }, ...myAreas].map((a) => (
              <ToggleGroupItem key={a.key} value={a.key} className="h-auto min-h-11 min-w-0 flex-1 whitespace-normal px-2 py-1 leading-tight sm:flex-none sm:px-3">
                {a.label} <span className="tabular-nums text-muted-foreground">{areaCounts[a.key]}</span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        )}
        <ReportDialog {...formProps} defaultArea={filter === "todas" ? undefined : filter} />
      </div>
      <div className="grid gap-4 xl:grid-cols-2 xl:items-start 2xl:grid-cols-4">
        {GROUPS.map(({ status, title, empty, Icon, fill, text }) => {
          const list = lists[status];
          const id = `faltantes-${status}`;
          const label = (
            <>
              <span className={`size-2 shrink-0 rounded-full ${fill}`} aria-hidden />
              <span className="flex-1">{title}</span>
              <span className="tabular-nums">{list.length}</span>
            </>
          );
          const headCls = "items-center gap-3 px-4 text-xs font-medium tracking-wider text-muted-foreground uppercase";
          return (
            <section key={status} className="surface">
              <h2 className="xl:hidden">
                <button
                  type="button"
                  aria-expanded={open[status]}
                  aria-controls={id}
                  onClick={() => setOpen((o) => ({ ...o, [status]: !o[status] }))}
                  className={`tocable flex min-h-[52px] w-full text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${headCls} ${open[status] ? "rounded-t-2xl border-b border-border" : "rounded-2xl"}`}
                >
                  {label}
                  <ChevronDown
                    strokeWidth={1.75}
                    aria-hidden
                    className={`size-5 shrink-0 text-brand transition-transform ${open[status] ? "rotate-180" : ""}`}
                  />
                </button>
              </h2>
              <h2 className={`hidden min-h-[52px] rounded-t-2xl border-b border-border xl:flex ${headCls}`}>{label}</h2>
              <div
                id={id}
                className={`grid transition-[grid-template-rows,visibility] duration-300 ease-out xl:grid-rows-[1fr] ${open[status] ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr] xl:visible"}`}
              >
                <div className="min-h-0 overflow-hidden rounded-b-2xl">
                  {list.length === 0 ? (
                    <p className="flex items-center justify-center gap-2 p-6 text-sm text-muted-foreground">
                      <Icon className="size-5" strokeWidth={1.75} aria-hidden />
                      {empty}
                    </p>
                  ) : (
                    <ul>
                      {list.map((s) => (
                        <motion.li
                          key={s.id}
                          layout={!reduce}
                          className="flex min-h-[52px] items-center gap-3 border-b border-border px-4 py-2 last:border-b-0"
                        >
                          <div className="min-w-0 flex-1">
                            <p className={`text-[15px] [overflow-wrap:anywhere] ${status === "resuelto" ? "text-muted-foreground" : ""}`}>
                              {s.description}{s.qty && ` · ${s.qty}`}
                            </p>
                            <p
                              className={`text-xs ${isStale(s, now) ? "text-[color-mix(in_oklab,var(--down)_75%,black)]" : "text-muted-foreground"}`}
                              suppressHydrationWarning
                            >
                              {AREAS.find((a) => a.key === s.area)?.label} · {ago(s.created_at, now)}
                              {s.created_by && names[s.created_by] ? ` · ${names[s.created_by]}` : ""}
                            </p>
                          </div>
                          {status === "capturado" && canApprove(s) && (
                            <Button className="min-h-11" onClick={() => move(s.id, "aprobado")}>
                              <Check strokeWidth={1.75} aria-hidden />
                              Aprobar
                            </Button>
                          )}
                          {status === "aprobado" && role === "dueno" && (
                            <Button
                              className="min-h-11 bg-ref text-[color-mix(in_oklab,var(--ref)_25%,black)] hover:bg-ref/85"
                              onClick={() => move(s.id, "pedido")}
                            >
                              <Truck strokeWidth={1.75} aria-hidden />
                              Ya lo pedí
                            </Button>
                          )}
                          {status === "pedido" && role === "dueno" && (
                            <Button className="min-h-11 bg-up text-white hover:bg-up/85" onClick={() => move(s.id, "resuelto")}>
                              <CheckCheck strokeWidth={1.75} aria-hidden />
                              Ya llegó
                            </Button>
                          )}
                          {status === "resuelto" && (
                            // Etiqueta, no botón: verde suave y redonda para que nadie la toque esperando algo.
                            <span className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-ok/15 px-2.5 py-1 text-xs font-medium ${text}`}>
                              <CheckCheck className="size-3.5" strokeWidth={1.75} aria-hidden />
                              Llegó
                            </span>
                          )}
                        </motion.li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
