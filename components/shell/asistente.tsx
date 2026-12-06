"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Send, TriangleAlert, X } from "lucide-react";
import taru from "@/public/brand/taru.png";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { TarjetaAccion, type EstadoAccion } from "@/components/shell/tarjeta-accion";
import { TEMAS, type PreguntaId, type Respuesta } from "@/lib/asistente-temas";
import { ACTUALIZA } from "@/lib/realtime";
import { diaLaboral } from "@/lib/reglas/asistencia";
import { mueve } from "@/lib/resumen-reglas";
import { cn } from "@/lib/utils";

type Resumen = { linea: string | null; revisar: string[]; bien: string[]; mas: number };
type Bot = Resumen | { cerrado: true } | { vacio: true };
type Tarjeta = { id: string; texto: string; detalle?: string[]; estado: EstadoAccion; mensaje?: string };
type Msg = { de: "yo" | "bot"; texto?: string; lineas?: string[]; resumen?: Resumen; link?: Respuesta["link"]; otro?: string; tarjeta?: Tarjeta };
type Fila = { id: string; de: "andres" | "asistente" | "accion"; lineas: string[]; accion?: Omit<Tarjeta, "id"> };

const FALLO = "No pude revisar eso. Abre el módulo para verlo.";
const SIN_RESPUESTA = "No pude contestar. Intenta de nuevo.";
// Pastilla de la fila de preguntas rápidas (44 px); el contorno va por dentro porque la caja recorta.
const chip =
  "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-border px-4 text-sm outline-none transition-colors hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50";
const entra = "animate-in fade-in slide-in-from-bottom-1 fill-mode-backwards motion-reduce:animate-none";
const burbuja = "max-w-[85%] rounded-2xl px-3 py-2 text-sm wrap-break-word whitespace-pre-line";
const deTaru = "self-start rounded-bl-sm bg-muted";
const diaSemana = new Intl.DateTimeFormat("es-MX", { weekday: "long", timeZone: "UTC" });
const fecha = (d: string) => new Date(`${d}T00:00:00Z`);
const cerrado = (d: string, cerrados: number[]) => cerrados.includes(fecha(d).getUTCDay() || 7);

/**
 * Dónde va el chat con el teclado abierto, con las medidas del visualViewport (null = sin teclado).
 * El iPhone recorre la vista `desplazado` px para mostrar la caja de texto y un `fixed` se recorre con ella:
 * top/bottom lo compensan, así el chat va de arriba a abajo de la pantalla y `relleno` (el teclado) deja la caja a la vista.
 */
export function conTeclado(innerHeight: number, vista: number, desplazado: number) {
  // Hay teclado si la vista se achica más de 80 px (menos son las barras del navegador). Sin restar el recorrido:
  // al arrastrar hasta el fondo, el recorrido iguala al teclado y el chat se soltaba (captura de Alex, iOS 26).
  if (innerHeight - vista <= 80) return null;
  const d = Math.round(desplazado);
  return { top: d, bottom: -d, relleno: Math.round(innerHeight - vista) };
}

/** Con red o sin red, según el celular: el punto verde de Taru no debe decir "En línea" sin conexión. */
function suscribirRed(aviso: () => void) {
  window.addEventListener("online", aviso);
  window.addEventListener("offline", aviso);
  return () => {
    window.removeEventListener("online", aviso);
    window.removeEventListener("offline", aviso);
  };
}

/** Saludo según la hora del restaurante. Es texto fijo: no lo escribe la IA. */
export const saludoPorHora = (h: number) => (h >= 6 && h < 12 ? "Buenos días" : h >= 12 && h < 19 ? "Buenas tardes" : "Buenas noches");
// Al volver a la app después de este rato en segundo plano, Taru saluda otra vez; menos es solo cambiar de app un momento.
const AUSENCIA_MS = 5 * 60_000;

/** Lo primero que dice Taru cada día al abrir el chat. Las tareas que nombra existen como acciones (lib/asistente-ia/acciones*.ts). */
export const saludoDeTaru = (nombre: string | undefined, restaurante: string) =>
  [
    `¡Hola${nombre ? `, ${nombre}` : ""}! 👋 ¿Cómo estás?`,
    `Soy Taru, tu asistente en ${restaurante}. Pregúntame por la venta, los faltantes, los pedidos o tu equipo, o cómo se hace algo en el sistema.`,
    "También hago tareas por ti: poner turnos, mandar avisos, anotar gastos o aprobar cortes. ✅",
    "Dime qué necesitas o toca uno de los botones de arriba.",
  ].join("\n");

/** Lo que Taru recuerda bajo el saludo: los cortes que el dueño no ha aprobado (null = nada que decir). */
export const pendienteDeTaru = (n: number) => (n > 0 ? `Tienes ${n} ${n === 1 ? "corte" : "cortes"} por aprobar` : null);

/** Día anterior más cercano que abrió, hasta 7 atrás (lunes cerrado → domingo). */
export function ultimoAbierto(dia: string, cerrados: number[]): string {
  let d = dia;
  for (let i = 0; i < 7; i++) {
    d = mueve(d, -1);
    if (!cerrado(d, cerrados)) break;
  }
  return d;
}

/** Plática de hoy del servidor → mensajes. Las filas "accion" sin tarjeta (Andrés confirmó/canceló…) no se pintan: la tarjeta ya muestra su estado. */
export function aMensajes(filas: Fila[]): Msg[] {
  const out: Msg[] = [];
  let tarjetas: Msg[] = []; // la propuesta se guarda antes que la respuesta a la que pertenece: va justo después de ella
  const soltar = () => {
    out.push(...tarjetas);
    tarjetas = [];
  };
  for (const f of filas) {
    if (f.accion) tarjetas.push({ de: "bot", tarjeta: { id: f.id, ...f.accion } });
    else if (f.de === "andres") {
      soltar();
      out.push({ de: "yo", texto: f.lineas.join("\n") });
    } else if (f.de === "asistente") {
      out.push({ de: "bot", lineas: f.lineas });
      soltar();
    }
  }
  soltar();
  return out;
}

const pedirResumen = (slug: string, dia: string, semana = false, precarga = false): Promise<Bot | null> =>
  fetch("/api/resumen/bot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, dia, semana, precarga }) })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

/** Taru, el chat del dueño: texto libre, preguntas rápidas por tema y tarjetas de confirmación. La plática de hoy se carga del servidor al abrir. */
export function Asistente({ slug, restaurante, timezone, nombre, cerrados, cortesPorAprobar = 0 }: { slug: string; restaurante: string; timezone: string; nombre: string | null; cerrados: number[]; cortesPorAprobar?: number }) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [cargando, setCargando] = useState<string | null>(null);
  const [tema, setTema] = useState<string | null>(null);
  const [borrador, setBorrador] = useState("");
  // La plática de hoy se pide una sola vez, al primer abrir. `lista`: ya contestó el servidor (con plática o sin ella).
  const abierto = useRef(false);
  const [lista, setLista] = useState(false);
  // Solo se animan los mensajes que llegan con el chat abierto: los primeros `desde` ya estaban (plática de hoy, o al volver a abrir) y salen puestos.
  const [desde, setDesde] = useState(0);
  const caja = useRef<HTMLDivElement>(null);
  // Al montarse la caja (cada vez que se abre el chat) baja a lo más nuevo. El efecto de abajo no alcanza: corre antes de que la ventana exista
  // y el chat se quedaba en el primer mensaje del día. Función fija: si cambiara en cada pintada, bajaría la plática a cada tecla.
  const alMontarCaja = useCallback((el: HTMLDivElement | null) => {
    caja.current = el;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);
  const area = useRef<HTMLTextAreaElement>(null);
  const devolverFoco = useRef(false);
  const primer = nombre?.trim().split(/\s+/)[0];
  const t = TEMAS.find((x) => x.id === tema);
  const actividad = { href: `/${slug}/actividad`, label: "Actividad" };
  const q = encodeURIComponent(slug);
  const enLinea = useSyncExternalStore(suscribirRed, () => navigator.onLine, () => true);

  // Saludo junto al botón cada vez que se abre la app (Alex, 5 dic): al cargar y al volver tras un rato en segundo plano,
  // porque la app instalada casi nunca recarga. Es fijo: no pasa por la IA ni entra a la plática. Guarda "Buenos días" / tardes / noches.
  const [bienvenida, setBienvenida] = useState<string | null>(null);
  useEffect(() => {
    const saludar = () => {
      const h = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: timezone }).format(new Date()));
      setBienvenida(saludoPorHora(h));
    };
    const t = setTimeout(saludar, 800);
    let salio = 0;
    const alVolver = () => {
      if (document.hidden) {
        salio = Date.now();
        // Al salir se quita: el iPhone congela la app y, al volver, el mismo texto no se repintaría ni reiniciaría sus 10 segundos.
        setBienvenida(null);
      } else if (salio && Date.now() - salio >= AUSENCIA_MS) {
        salio = 0;
        saludar();
      }
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [timezone]);
  useEffect(() => {
    if (!bienvenida) return;
    const t = setTimeout(() => setBienvenida(null), 10000);
    return () => clearTimeout(t);
  }, [bienvenida]);

  // Teclado del celular: iPhone y Android lo ponen encima de la página sin achicarla; null = sin teclado.
  const [teclado, setTeclado] = useState<ReturnType<typeof conTeclado>>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return;
    const medir = () => {
      const n = conTeclado(window.innerHeight, vv.height, vv.offsetTop);
      // Mismas medidas: el mismo objeto, para no repintar (ni bajar la plática) en cada scroll del iPhone.
      setTeclado((p) => (p?.top === n?.top && p?.bottom === n?.bottom && p?.relleno === n?.relleno ? p : n));
    };
    medir();
    vv.addEventListener("resize", medir);
    vv.addEventListener("scroll", medir);
    return () => {
      vv.removeEventListener("resize", medir);
      vv.removeEventListener("scroll", medir);
      setTeclado(null);
    };
  }, [open]);

  // Lo más nuevo siempre a la vista, dentro de la caja (sin mover la página).
  useEffect(() => {
    if (caja.current) caja.current.scrollTop = caja.current.scrollHeight;
  }, [msgs, cargando, open, teclado]);

  // Tras mandar con el teclado, el foco vuelve a la caja de texto cuando llega la respuesta.
  useEffect(() => {
    if (!cargando && devolverFoco.current) {
      devolverFoco.current = false;
      area.current?.focus({ preventScroll: true });
    }
  }, [cargando]);

  function abrir(o: boolean) {
    setOpen(o);
    setBienvenida(null);
    if (o) setDesde(msgs.length);
    if (!o || abierto.current) return;
    abierto.current = true;
    const hoy = diaLaboral(new Date().getTime(), timezone);
    fetch(`/api/asistente/chat?slug=${q}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((d: { mensajes: Fila[] } | null) => {
        setLista(true);
        if (!d) return;
        const previos = aMensajes(d.mensajes);
        setMsgs((ms) => (ms.length ? ms : previos));
        setDesde((n) => n || previos.length);
        // Primera vez del día: calienta la caché del resumen para que el botón conteste rápido. No queda en el historial.
        if (!d.mensajes.length && !cerrado(hoy, cerrados)) void pedirResumen(slug, hoy, false, true);
      });
  }

  async function preguntar(texto: string, espera: string, respuesta: Promise<Msg[]>) {
    setMsgs((ms) => [...ms, { de: "yo", texto }]);
    setTema(null);
    setCargando(espera);
    const nuevos = await respuesta;
    setMsgs((ms) => [...ms, ...nuevos]);
    setCargando(null);
  }

  function resumen(texto: string, dia: string, semana = false, siCerrado = "Ese día no abrió.") {
    // Actividad de ese día: ahí está la lista completa de "Lo que hay que revisar".
    const link = { ...actividad, href: `${actividad.href}?dia=${dia}` };
    preguntar(texto, "Preparando tu resumen…", (async (): Promise<Msg[]> => {
      // Siempre pide de nuevo (sin precarga) para que quede en el historial; la caché del servidor lo hace barato.
      const d = await pedirResumen(slug, dia, semana);
      if (!d) return [{ de: "bot", texto: FALLO, link }];
      if ("cerrado" in d) return [{ de: "bot", texto: siCerrado, link, otro: ultimoAbierto(dia, cerrados) }];
      if ("vacio" in d) return [{ de: "bot", texto: "Ese día no hay datos para resumir.", link }];
      return [{ de: "bot", resumen: d, link }];
    })());
  }

  function tocar(id: PreguntaId, texto: string) {
    const hoy = diaLaboral(new Date().getTime(), timezone);
    // La semana son los 7 días antes de hoy, sin hoy.
    if (id.startsWith("resumen_")) resumen(texto, id === "resumen_hoy" ? hoy : mueve(hoy, -1), id === "resumen_semana", id === "resumen_hoy" ? "Hoy está cerrado." : "Ayer no abrió.");
    else
      preguntar(texto, "Revisando…", fetch(`/api/asistente?slug=${q}&q=${id}`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .then((d: Respuesta | null): Msg[] => [d ? { de: "bot", lineas: d.lineas, texto: d.vacio, link: d.link } : { de: "bot", texto: FALLO }]));
  }

  function enviar() {
    const texto = borrador.trim();
    if (!texto || cargando) return;
    setBorrador("");
    devolverFoco.current = true;
    preguntar(texto, "Revisando…", fetch("/api/asistente/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, texto }) })
      .then(async (r): Promise<Msg[]> => {
        const d = await r.json();
        if (!r.ok || d.error) return [{ de: "bot", texto: d.error ?? SIN_RESPUESTA }];
        return [
          ...(d.lineas.length || d.link ? [{ de: "bot", lineas: d.lineas, link: d.link ?? undefined } as Msg] : []),
          ...(d.propuestas as { id: string; texto: string; detalle?: string[] }[]).map((p): Msg => ({ de: "bot", tarjeta: { ...p, estado: "pendiente" } })),
        ];
      })
      .catch((): Msg[] => [{ de: "bot", texto: SIN_RESPUESTA }]));
  }

  async function confirmar(id: string, si: boolean) {
    const { estado, mensaje } = await fetch("/api/asistente/confirmar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, id, si }) })
      .then(async (r): Promise<{ estado: EstadoAccion; mensaje?: string }> => {
        const d = (await r.json()) as { estado?: string; mensaje?: string };
        // "pendiente", error o desconocido: se ve como fallo; el mensaje dice por qué (p. ej. "Los montos cambiaron…").
        return d.estado === "hecha" || d.estado === "rechazada" ? { estado: d.estado } : { estado: "fallo", mensaje: d.mensaje };
      })
      .catch((): { estado: EstadoAccion; mensaje?: string } => ({ estado: "fallo" }));
    setMsgs((ms) => ms.map((m) => (m.tarjeta?.id === id ? { ...m, tarjeta: { ...m.tarjeta, estado, mensaje } } : m)));
    // Lo que hizo (aprobar un corte, pagar, mover asistencia) cambia la pantalla de abajo: que traiga lo nuevo.
    if (estado === "hecha") window.dispatchEvent(new Event(ACTUALIZA));
  }

  return (
    <Sheet open={open} onOpenChange={abrir}>
      <SheetTrigger
        aria-label={`Taru, tu asistente${enLinea ? ", en línea" : ""}`}
        className="fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg outline-none transition-transform hover:scale-105 focus-visible:ring-3 focus-visible:ring-ring/50 md:bottom-6 print:hidden"
      >
        {/* eager: el botón siempre está a la vista; con la carga perezosa el círculo salía vacío un instante. */}
        <Image src={taru} alt="" unoptimized loading="eager" className="size-9" />
        {/* En línea: punto verde con un latido lento. Solo mueve tamaño y opacidad, no le cuesta a la página. */}
        {enLinea && (
          <span className="absolute top-0 right-0 flex size-4" aria-hidden>
            <span className="absolute inset-0 animate-[ping_2s_cubic-bezier(0,0,0.2,1)_infinite] rounded-full bg-ok motion-reduce:hidden" />
            <span className="relative size-4 rounded-full border-2 border-background bg-ok" />
          </span>
        )}
      </SheetTrigger>
      {bienvenida && !open && (
        // Globito a la izquierda del botón; tocarlo abre el chat. Se va solo a los 10 segundos.
        <div
          role="status"
          className={cn(
            "fixed right-20 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-30 flex max-w-64 items-start gap-1 rounded-2xl rounded-br-sm border border-border bg-popover py-2.5 pr-1 pl-3.5 text-sm text-popover-foreground shadow-lg md:bottom-7 print:hidden",
            entra,
          )}
        >
          <div className="min-w-0 flex-1">
            <button type="button" className="block w-full text-left outline-none focus-visible:underline" onClick={() => abrir(true)}>
              <span className="block font-semibold">¡Hola{primer ? `, ${primer}` : ""}! Soy Taru 👋</span>
              <span className="block text-muted-foreground">{bienvenida}. ¿En qué te ayudo?</span>
            </button>
            {pendienteDeTaru(cortesPorAprobar) && (
              <Link href={`/${slug}/caja`} onClick={() => setBienvenida(null)} className="mt-1 flex min-h-11 items-center font-medium text-primary underline outline-none focus-visible:outline-2 focus-visible:outline-primary">
                {pendienteDeTaru(cortesPorAprobar)}
              </Link>
            )}
          </div>
          <button
            type="button"
            aria-label="Cerrar saludo"
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-primary/5 focus-visible:outline-2 focus-visible:outline-primary"
            onClick={() => setBienvenida(null)}
          >
            <X className="size-4" strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      )}
      <SheetContent
        side="bottom"
        // Celular: casi toda la pantalla, debajo de la muesca del iPhone. Escritorio: ventana de chat abajo a la derecha.
        className="gap-3 rounded-t-2xl p-4 pb-[max(env(safe-area-inset-bottom),1rem)] data-[side=bottom]:h-[calc(100dvh-max(env(safe-area-inset-top),1.5rem))] md:w-112 md:rounded-2xl md:border md:pb-4 md:data-[side=bottom]:right-6 md:data-[side=bottom]:bottom-6 md:data-[side=bottom]:left-auto md:data-[side=bottom]:h-[min(46rem,calc(100dvh-3rem))] print:hidden"
        // Con el teclado abierto: el chat tapa toda la pantalla (también la barra transparente de arriba del teclado del iPhone)
        // y el relleno deja la caja de texto justo arriba del teclado. Ver conTeclado.
        style={teclado ? { top: `calc(${teclado.top}px + max(env(safe-area-inset-top), 1.5rem))`, bottom: teclado.bottom, height: "auto", paddingBottom: teclado.relleno + 16 } : undefined}
      >
        {/* El estado va junto a la cara, no debajo: el encabezado mide 40 px con o sin teclado (antes, con teclado, 28). */}
        <SheetHeader className="flex-row items-center gap-3 p-0 pr-12">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary" aria-hidden>
            <Image src={taru} alt="" unoptimized className="size-7" />
          </span>
          <div className="grid min-w-0">
            <SheetTitle className="text-lg leading-tight font-semibold">Taru</SheetTitle>
            <SheetDescription className="flex items-center gap-1.5 text-xs">
              <span className={cn("size-2 shrink-0 rounded-full", enLinea ? "bg-ok" : "bg-muted-foreground/50")} aria-hidden />
              {enLinea ? "En línea" : "Sin conexión"} · tu asistente
            </SheetDescription>
          </div>
        </SheetHeader>

        {/* Preguntas rápidas: una fila con scroll de lado. */}
        {/* scrollbar-width thin: en Windows quita las flechas de la barra. */}
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:thin]">
          {t ? (
            <>
              <button type="button" className={chip} onClick={() => setTema(null)}>
                <ChevronLeft className="size-4" strokeWidth={1.75} aria-hidden />
                Temas
              </button>
              {t.preguntas.map((p) => (
                <button key={p.id} type="button" className={chip} disabled={!!cargando} onClick={() => tocar(p.id, p.label)}>
                  {p.label}
                </button>
              ))}
            </>
          ) : (
            <>
              <button
                type="button"
                className={cn(chip, "border-transparent bg-ref/15 font-medium text-[color-mix(in_oklab,var(--ref)_60%,black)] hover:bg-ref/25")}
                disabled={!!cargando}
                onClick={() => tocar("revisar", "¿Qué reviso hoy?")}
              >
                <TriangleAlert className="size-4" strokeWidth={1.75} aria-hidden />
                ¿Qué reviso hoy?
              </button>
              {TEMAS.map((x) => (
                <button key={x.id} type="button" className={chip} onClick={() => setTema(x.id)}>
                  <x.icon className="size-4" strokeWidth={1.75} aria-hidden />
                  {x.label}
                </button>
              ))}
            </>
          )}
        </div>

        {/* La plática: su propia caja con scroll. */}
        {/* overscroll-contain: al llegar al tope, el scroll no pasa a la página de atrás. */}
        <div ref={alMontarCaja} className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
          {/* mt-auto: con pocos mensajes quedan abajo, junto a la caja de texto, como en cualquier chat. */}
          <div className="mt-auto flex flex-col gap-2" aria-live="polite">
            {/* Saludo de cada día: fijo, no pasa por la IA ni se guarda. La plática empieza de cero cada día, así que siempre va primero.
                Espera a que llegue la plática de hoy: si saliera antes, brincaría hacia arriba al llegar los mensajes. */}
            {(lista || msgs.length > 0) && <div className={cn(burbuja, deTaru, !desde && entra)}>{saludoDeTaru(primer, restaurante)}</div>}
            {msgs.map((m, i) =>
              m.tarjeta ? (
                <TarjetaAccion key={i} {...m.tarjeta} onResponder={(si) => confirmar(m.tarjeta!.id, si)} />
              ) : (
                <div
                  key={i}
                  className={cn(burbuja, i >= desde && entra, m.de === "yo" ? "self-end rounded-br-sm bg-primary text-primary-foreground" : deTaru)}
                >
                  {m.resumen ? (
                    <VerResumen r={m.resumen} />
                  ) : m.lineas?.length ? (
                    // El punto que ya empieza con su emoji no lleva bolita: el emoji hace de viñeta (se decide por renglón, puede haber mezcla).
                    <ul className={cn("grid gap-1", m.lineas.length > 1 && "list-disc pl-4")}>
                      {m.lineas.map((l, j) => <li key={j} className={cn(m.lineas!.length > 1 && /^\p{Extended_Pictographic}/u.test(l) && "-ml-4 list-none")}>{l}</li>)}
                    </ul>
                  ) : (
                    m.texto
                  )}
                  {m.otro && (
                    <button type="button" className={cn(chip, "mt-2 bg-background")} disabled={!!cargando} onClick={() => resumen(`Resumen del ${diaSemana.format(fecha(m.otro!))}`, m.otro!)}>
                      Resumen del {diaSemana.format(fecha(m.otro))}
                    </button>
                  )}
                  {m.link && (
                    <Link href={m.link.href} replace onClick={() => abrir(false)} className="mt-2 flex min-h-11 items-center gap-1 font-medium text-primary underline outline-none focus-visible:outline-2 focus-visible:outline-primary">
                      Abrir {m.link.label}
                      <ChevronRight className="size-4" strokeWidth={1.75} aria-hidden />
                    </Link>
                  )}
                </div>
              ),
            )}
            {cargando && (
              <div className={cn(burbuja, deTaru, entra, "flex items-center gap-2 text-muted-foreground")}>
                {/* Tres puntos que brincan: Taru está escribiendo. */}
                <span className="flex gap-1" aria-hidden>
                  {[0, 150, 300].map((d) => (
                    <span key={d} className="size-1.5 animate-bounce rounded-full bg-current motion-reduce:animate-none" style={{ animationDelay: `${d}ms` }} />
                  ))}
                </span>
                {cargando}
              </div>
            )}
          </div>
        </div>

        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            enviar();
          }}
        >
          <textarea
            ref={area}
            value={borrador}
            onChange={(e) => setBorrador(e.target.value)}
            onKeyDown={(e) => {
              // Enter envía; Shift+Enter hace salto de línea.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                enviar();
              }
            }}
            aria-label="Escribe tu pregunta"
            placeholder="Escribe aquí…"
            maxLength={1000}
            rows={1}
            // Sin disabled mientras espera: en el celular cerraría el teclado. enviar() ya no manda si está cargando.
            className="max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-input bg-background px-3 py-2.5 text-base [field-sizing:content] outline-none placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
          />
          <Button type="submit" size="icon" className="size-11 shrink-0" aria-label="Enviar" disabled={!borrador.trim() || !!cargando}>
            <Send strokeWidth={1.75} aria-hidden />
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function VerResumen({ r }: { r: Resumen }) {
  return (
    <div className="grid gap-2">
      {r.linea && <p>{r.linea}</p>}
      <Lista titulo="Revisa" punto="bg-ref" items={r.revisar} />
      <Lista titulo="Va bien" punto="bg-ok" items={r.bien} />
      {r.mas > 0 && <p className="text-muted-foreground">y {r.mas} más en Actividad.</p>}
    </div>
  );
}

function Lista({ titulo, punto, items }: { titulo: string; punto: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="flex items-center gap-1.5 font-medium">
        <span className={cn("size-2 shrink-0 rounded-full", punto)} aria-hidden />
        {titulo}
      </p>
      <ul className="mt-1 grid gap-1 pl-3.5">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  );
}
