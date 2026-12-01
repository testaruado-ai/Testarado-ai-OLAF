"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellOff, Trash2 } from "lucide-react";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { esInstalada } from "@/lib/instalar";
import { activarAvisos, desactivarAvisos, estadoAvisos, urlInterna, type EstadoAvisos } from "@/lib/push";
import { useRealtime } from "@/lib/realtime";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

export type Aviso = Pick<Tables<"notificaciones">, "id" | "titulo" | "cuerpo" | "url" | "created_at" | "read_at">;
const AVISO_COLS = "id, titulo, cuerpo, url, created_at, read_at";

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function hace(iso: string) {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  const rtf = new Intl.RelativeTimeFormat("es-MX", { numeric: "auto", style: "short" });
  if (min < 1) return "ahora";
  if (min < 60) return rtf.format(-min, "minute");
  if (min < 1440) return rtf.format(-Math.round(min / 60), "hour");
  return rtf.format(-Math.round(min / 1440), "day");
}

/** Un aviso en su barrita de vidrio. Se borra con el bote o deslizando a cualquier lado (detrás aparece el rojo). */
function AvisoFila({ a, reduce, onAbrir, onBorrar }: { a: Aviso; reduce: boolean; onAbrir: () => void; onBorrar: (dir: number) => void }) {
  const x = useMotionValue(0);
  const fondo = useTransform(x, (v) => Math.min(1, Math.abs(v) / 40));
  const arrastre = useRef(false); // un deslizamiento no debe abrir el aviso al soltar
  return (
    <motion.li
      layout={!reduce}
      className="relative"
      variants={{ fuera: (dirs: Record<string, number>) => (reduce ? { opacity: 0 } : { x: (dirs[a.id] ?? 1) * 420, opacity: 0, transition: { duration: 0.2 } }) }}
      exit="fuera"
    >
      <motion.div aria-hidden style={{ opacity: fondo }} className="absolute inset-0 flex items-center justify-between rounded-2xl bg-destructive/15 px-5 text-destructive">
        <Trash2 className="size-5" strokeWidth={1.75} />
        <Trash2 className="size-5" strokeWidth={1.75} />
      </motion.div>
      <motion.div
        drag={reduce ? false : "x"}
        dragDirectionLock
        dragSnapToOrigin
        dragElastic={0.6}
        style={{ x, touchAction: "pan-y" }}
        onDragStart={() => (arrastre.current = true)}
        onDragEnd={(_, info) => {
          setTimeout(() => (arrastre.current = false), 0);
          if (Math.abs(info.offset.x) > 110 || Math.abs(info.velocity.x) > 700) onBorrar(Math.sign(info.offset.x) || 1);
        }}
        className={cn(
          "relative flex items-center gap-1 rounded-2xl border bg-white/80 shadow-[0_4px_16px_rgb(0_0_0/0.06)] backdrop-blur-xl",
          a.read_at ? "border-white/70" : "border-brand/30",
        )}
      >
        <button
          type="button"
          onClick={() => !arrastre.current && onAbrir()}
          className="flex h-[84px] min-w-0 flex-1 items-center gap-3 rounded-2xl py-3 pl-4 text-left outline-none focus-visible:outline-2 focus-visible:outline-primary"
        >
          {/* Mismo alto en todas (pedido de Alex): 2 renglones como máximo. Semáforo: dorado sin leer, verde leído. */}
          <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", a.read_at ? "bg-ok" : "bg-ref")} />
          <span className="min-w-0 flex-1">
            <span className={cn("line-clamp-2 text-sm", a.read_at ? "text-foreground/80" : "font-medium")}>{a.cuerpo}</span>
            <span className="block text-xs text-muted-foreground">{hace(a.created_at)}</span>
          </span>
          {!a.read_at && <span className="sr-only">Sin leer</span>}
        </button>
        <Button
          variant="ghost"
          className="m-1 size-11 shrink-0 bg-transparent text-destructive/80 hover:bg-destructive/10 hover:text-destructive"
          aria-label={`Borrar aviso: ${a.cuerpo}`}
          onClick={() => onBorrar(1)}
        >
          <Trash2 strokeWidth={1.75} aria-hidden />
        </Button>
      </motion.div>
    </motion.li>
  );
}

export function Campana({ restaurantId, initial, unread: unread0, slug }: { restaurantId: string; initial: Aviso[]; unread: number; slug: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(initial);
  const [unread, setUnread] = useState(unread0);
  const [estado, setEstado] = useState<EstadoAvisos | null>(null);
  const [cambiando, setCambiando] = useState(false);
  // En la app instalada se dice "en este celular"; abierta en el navegador, "en este navegador".
  const [donde, setDonde] = useState("en este celular");
  const reduce = useReducedMotion() ?? false;
  const [dirs, setDirs] = useState<Record<string, number>>({}); // hacia dónde sale cada aviso borrado

  // borrada_at: borrar es esconder (0034); la fila se queda para que el mismo recordatorio no se recree.
  const refetch = useCallback(async () => {
    const supabase = createClient();
    const [lista, cuenta] = await Promise.all([
      supabase.from("notificaciones").select(AVISO_COLS).eq("restaurant_id", restaurantId).is("borrada_at", null).order("created_at", { ascending: false }).limit(20),
      supabase.from("notificaciones").select("id", { count: "exact", head: true }).eq("restaurant_id", restaurantId).is("read_at", null).is("borrada_at", null),
    ]);
    if (lista.data) setItems(lista.data);
    if (cuenta.count !== null) setUnread(cuenta.count);
  }, [restaurantId]);

  useRealtime(
    "notificaciones",
    restaurantId,
    (p) => {
      const row = p.new as Aviso & { borrada_at: string | null };
      if (row.borrada_at) {
        // Borrado en otro aparato: se quita de esta lista.
        const antes = items.find((i) => i.id === row.id);
        if (!antes) return;
        setItems((cur) => cur.filter((i) => i.id !== row.id));
        if (!antes.read_at) setUnread((n) => Math.max(0, n - 1));
        return;
      }
      if (p.eventType === "INSERT") {
        if (items.some((i) => i.id === row.id)) return;
        setItems((cur) => [row, ...cur].slice(0, 20));
        if (!row.read_at) setUnread((n) => n + 1);
      } else if (p.eventType === "UPDATE") {
        const antes = items.find((i) => i.id === row.id);
        if (!antes) return;
        setItems((cur) => cur.map((i) => (i.id === row.id ? { ...i, read_at: row.read_at } : i)));
        if (!antes.read_at && row.read_at) setUnread((n) => Math.max(0, n - 1));
        else if (antes.read_at && !row.read_at) setUnread((n) => n + 1);
      }
    },
    () => void refetch(),
  );

  // Tocar la notificación del celular abre la app con ?aviso=<id>: se marca leído (idempotente) y se quita el parámetro.
  // Se lee al crear el estado, así las dos campanitas (celular y escritorio) lo ven antes de que la primera lo quite.
  const [avisoUrl] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(location.search).get("aviso")));
  useEffect(() => {
    if (!avisoUrl) return;
    const params = new URLSearchParams(location.search);
    if (params.has("aviso")) {
      params.delete("aviso");
      const resto = params.toString();
      history.replaceState(null, "", location.pathname + (resto ? `?${resto}` : "") + location.hash);
    }
    void createClient().from("notificaciones").update({ read_at: new Date().toISOString() }).eq("id", avisoUrl).is("read_at", null)
      .then(() => void refetch());
  }, [avisoUrl, refetch]);

  function alAbrir(v: boolean) {
    setOpen(v);
    if (!v) return;
    setDonde(esInstalada() ? "en este celular" : "en este navegador");
    void estadoAvisos().then(setEstado);
  }

  function abrir(a: Aviso) {
    setOpen(false);
    if (!a.read_at) {
      const ahora = new Date().toISOString();
      setItems((cur) => cur.map((i) => (i.id === a.id ? { ...i, read_at: ahora } : i)));
      setUnread((n) => Math.max(0, n - 1));
      void createClient().from("notificaciones").update({ read_at: ahora }).eq("id", a.id).then(({ error }) => {
        if (error) void refetch();
      });
    }
    // replace: la pantalla del aviso toma el lugar de la ventana de avisos en el historial ("atrás" no regresa a ella).
    router.replace(urlInterna(a.url, slug, location.origin));
  }

  async function marcarTodo() {
    const ahora = new Date().toISOString();
    setItems((cur) => cur.map((i) => ({ ...i, read_at: i.read_at ?? ahora })));
    setUnread(0);
    const { error } = await createClient().from("notificaciones").update({ read_at: ahora }).eq("restaurant_id", restaurantId).is("read_at", null);
    if (error) {
      toast.error("No se pudieron marcar los avisos. Intenta de nuevo.");
      void refetch();
    }
  }

  async function borrar(a: Aviso, dir: number) {
    setDirs((d) => ({ ...d, [a.id]: dir }));
    setItems((cur) => cur.filter((i) => i.id !== a.id));
    if (!a.read_at) setUnread((n) => Math.max(0, n - 1));
    const { error } = await createClient().from("notificaciones").update({ borrada_at: new Date().toISOString() }).eq("id", a.id);
    if (error) {
      toast.error("No se pudo borrar el aviso. Intenta de nuevo.");
      return void refetch();
    }
    toast("Aviso borrado", { duration: 6000, action: { label: "Deshacer", onClick: () => void recuperar(a) } });
  }

  async function recuperar(a: Aviso) {
    const { error } = await createClient().from("notificaciones").update({ borrada_at: null }).eq("id", a.id);
    if (error) toast.error("No se pudo recuperar el aviso. Intenta de nuevo.");
    void refetch();
  }

  async function activar() {
    setCambiando(true);
    const r = await activarAvisos(VAPID!);
    setCambiando(false);
    if (r !== "error") return setEstado(r); // activarAvisos ya guardó: no se vuelve a llamar al rpc
    toast.error("No se pudieron activar los avisos. Intenta de nuevo.");
    setEstado(await estadoAvisos());
  }

  async function desactivar() {
    setCambiando(true);
    const ok = await desactivarAvisos();
    setCambiando(false);
    if (!ok) return void toast.error("No se pudieron desactivar los avisos. Intenta de nuevo.");
    setEstado("inactivo");
    toast.success(`Avisos desactivados ${donde}`);
  }

  return (
    <Sheet open={open} onOpenChange={alAbrir}>
      <SheetTrigger
        aria-label={unread > 0 ? `Avisos, ${unread} sin leer` : "Avisos"}
        className="relative flex size-11 shrink-0 items-center justify-center rounded-xl outline-none transition-colors hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <Bell className="size-5" strokeWidth={1.75} aria-hidden />
        {unread > 0 && (
          <span aria-hidden className="absolute top-1 right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 text-[0.65rem] leading-none font-semibold text-primary-foreground">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </SheetTrigger>
      <SheetContent side="right" className="glass data-[side=right]:w-full">
        <SheetHeader className="pr-16">
          <SheetTitle className="font-display text-lg">Avisos</SheetTitle>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
          {unread > 0 && (
            <Button variant="ghost" className="min-h-11 self-start" onClick={() => void marcarTodo()}>
              Marcar todo como leído
            </Button>
          )}
          {/* overflow-x-hidden: al deslizar, el aviso sale de lado sin mover el panel */}
          <ul className="-mx-1 grid flex-1 content-start gap-2 overflow-x-hidden overflow-y-auto px-1 py-1">
            {items.length === 0 && <li className="px-3 py-6 text-center text-muted-foreground">No tienes avisos</li>}
            <AnimatePresence initial={false} custom={dirs}>
              {items.map((a) => (
                <AvisoFila key={a.id} a={a} reduce={reduce} onAbrir={() => abrir(a)} onBorrar={(dir) => void borrar(a, dir)} />
              ))}
            </AnimatePresence>
          </ul>
          <div className="grid gap-3 border-t border-primary/10 pt-3 text-sm">
            {estado === "activo" && (
              <Button variant="outline" className="min-h-11" disabled={cambiando} onClick={() => void desactivar()}>
                Desactivar avisos
              </Button>
            )}
            {estado === "inactivo" && VAPID && (
              <Button className="min-h-11" disabled={cambiando} onClick={() => void activar()}>
                Activar avisos {donde}
              </Button>
            )}
            {estado === "bloqueado" && (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <BellOff className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                Avisos bloqueados: actívalos en los ajustes del navegador.
              </p>
            )}
            {estado === "iphone_sin_instalar" && (
              <p className="text-muted-foreground">Para recibir avisos en tu iPhone: Compartir → Agregar a inicio, y abre la app desde ahí.</p>
            )}
            {estado === "no_soportado" && (
              <p className="text-muted-foreground">Este navegador no recibe avisos. En Android ábrela en Chrome; en iPhone, instálala desde Safari.</p>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
