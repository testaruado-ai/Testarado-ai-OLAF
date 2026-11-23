"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Sparkles, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { TEMAS, type PreguntaId, type Respuesta } from "@/lib/asistente-temas";
import { diaLaboral } from "@/lib/reglas/asistencia";
import { mueve } from "@/lib/resumen-reglas";
import { cn } from "@/lib/utils";

type Resumen = { linea: string | null; revisar: string[]; bien: string[]; mas: number };
type Bot = Resumen | { cerrado: true } | { vacio: true };
type Msg = { de: "yo" | "bot"; texto?: string; lineas?: string[]; resumen?: Resumen };
/** Vista tras una respuesta: abrir el módulo y, si el día estaba cerrado, el último día que abrió. */
type Fin = { link?: Respuesta["link"]; otro?: string };

const FALLO = "No pude revisar eso. Abre el módulo para verlo.";
// Mismo renglón que el menú "Más"; el contorno va por dentro porque la caja recorta.
const fila =
  "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[0.9375rem] outline-none transition-colors hover:bg-primary/5 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary disabled:pointer-events-none disabled:opacity-50";
const conBorde = `${fila} border border-border`;
const entra = "animate-in fade-in slide-in-from-bottom-1 fill-mode-backwards motion-reduce:animate-none";
const paso = (i: number) => ({ animationDelay: `${i * 40}ms` });
const diaSemana = new Intl.DateTimeFormat("es-MX", { weekday: "long", timeZone: "UTC" });
const fecha = (d: string) => new Date(`${d}T00:00:00Z`);
const cerrado = (d: string, cerrados: number[]) => cerrados.includes(fecha(d).getUTCDay() || 7);

/** Día anterior más cercano que abrió, hasta 7 atrás (lunes cerrado → domingo). */
export function ultimoAbierto(dia: string, cerrados: number[]): string {
  let d = dia;
  for (let i = 0; i < 7; i++) {
    d = mueve(d, -1);
    if (!cerrado(d, cerrados)) break;
  }
  return d;
}

const pedirResumen = (slug: string, dia: string, semana = false): Promise<Bot | null> =>
  fetch("/api/resumen/bot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, dia, semana }) })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

// Cada vista nueva queda a la vista dentro de la caja (sin mover la página) y con foco en su primer botón.
function mostrar(m: HTMLDivElement | null) {
  const c = m?.parentElement;
  if (!m || !c) return;
  c.scrollTop = Math.min(m.offsetTop, m.offsetTop + m.offsetHeight - c.clientHeight);
  m.querySelector<HTMLElement>("a, button:enabled")?.focus({ preventScroll: true });
}

/** Chat del dueño con un menú por temas (sin caja para escribir). Lo pedido vive solo en memoria de la pestaña. */
export function Asistente({ slug, timezone, nombre, cerrados }: { slug: string; timezone: string; nombre: string | null; cerrados: number[] }) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [cargando, setCargando] = useState<string | null>(null);
  const [tema, setTema] = useState<string | null>(null);
  const [fin, setFin] = useState<Fin | null>(null);
  // Resumen de hoy pedido al abrir por primera vez; se usa una sola vez.
  const pre = useRef<{ dia: string; at: number; p: Promise<Bot | null> | null } | null>(null);
  const primer = nombre?.trim().split(/\s+/)[0];
  const t = TEMAS.find((x) => x.id === tema);
  const actividad = { href: `/${slug}/actividad`, label: "Actividad" };

  function abrir(o: boolean) {
    setOpen(o);
    if (!o || pre.current) return;
    const at = new Date().getTime();
    const hoy = diaLaboral(at, timezone);
    pre.current = { dia: hoy, at, p: cerrado(hoy, cerrados) ? null : pedirResumen(slug, hoy) };
  }

  async function preguntar(texto: string, espera: string, respuesta: Promise<[Msg, Fin]>) {
    setMsgs((ms) => [...ms, { de: "yo", texto }]);
    setFin({});
    setCargando(espera);
    const [m, f] = await respuesta;
    setMsgs((ms) => [...ms, m]);
    setFin(f);
    setCargando(null);
  }

  function resumen(texto: string, dia: string, semana = false, siCerrado = "Ese día no abrió.") {
    const p = pre.current;
    // Solo si se pidió hace poco: el layout vive entre páginas y horas después ya no es "hoy".
    const previo = !semana && p?.dia === dia && new Date().getTime() - p.at < 5 * 60_000 ? p.p : null;
    if (p && previo) p.p = null; // después pide de nuevo: la caché del servidor lo hace barato
    // Actividad de ese día: ahí está la lista completa de "Lo que hay que revisar".
    const delDia = { ...actividad, href: `${actividad.href}?dia=${dia}` };
    preguntar(texto, "Preparando tu resumen…", (async (): Promise<[Msg, Fin]> => {
      const d = (await previo) ?? (await pedirResumen(slug, dia, semana));
      if (!d) return [{ de: "bot", texto: FALLO }, { link: delDia }];
      if ("cerrado" in d) return [{ de: "bot", texto: siCerrado }, { link: delDia, otro: ultimoAbierto(dia, cerrados) }];
      if ("vacio" in d) return [{ de: "bot", texto: "Ese día no hay datos para resumir." }, { link: delDia }];
      return [{ de: "bot", resumen: d }, { link: delDia }];
    })());
  }

  function tocar(id: PreguntaId, texto: string) {
    const hoy = diaLaboral(new Date().getTime(), timezone);
    // La semana son los 7 días antes de hoy, sin hoy.
    if (id.startsWith("resumen_")) resumen(texto, id === "resumen_hoy" ? hoy : mueve(hoy, -1), id === "resumen_semana", id === "resumen_hoy" ? "Hoy está cerrado." : "Ayer no abrió.");
    else
      preguntar(texto, "Revisando…", fetch(`/api/asistente?slug=${encodeURIComponent(slug)}&q=${id}`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .then((d: Respuesta | null): [Msg, Fin] => (d ? [{ de: "bot", lineas: d.lineas, texto: d.vacio }, { link: d.link }] : [{ de: "bot", texto: FALLO }, {}])));
  }

  const otro = fin?.otro;
  const link = fin?.link;
  const vista = fin ? "fin" : (tema ?? "temas");

  return (
    <Sheet open={open} onOpenChange={abrir}>
      <SheetTrigger
        aria-label="Tu asistente"
        className="fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg outline-none transition-transform hover:scale-105 focus-visible:ring-3 focus-visible:ring-ring/50 md:bottom-6 print:hidden"
      >
        <Sparkles className="size-6" strokeWidth={1.75} aria-hidden />
      </SheetTrigger>
      <SheetContent
        side="bottom"
        className="gap-3 rounded-t-2xl p-4 pb-[max(env(safe-area-inset-bottom),1rem)] md:w-90 md:rounded-2xl md:border md:pb-4 md:data-[side=bottom]:right-6 md:data-[side=bottom]:bottom-6 md:data-[side=bottom]:left-auto print:hidden"
      >
        <SheetHeader className="p-0 pr-12">
          <SheetTitle className="flex items-center gap-2 text-lg font-semibold">
            <Sparkles className="size-5 text-primary" strokeWidth={1.75} aria-hidden />
            Tu asistente
          </SheetTitle>
          <SheetDescription>{primer ? `Hola, ${primer}` : "Hola"}</SheetDescription>
        </SheetHeader>

        {/* Una sola caja con scroll: conversación y, debajo, la vista del menú. */}
        <div className="relative flex max-h-[60dvh] flex-col overflow-y-auto">
          <div className="flex flex-col gap-2" aria-live="polite">
            {msgs.map((m, i) => (
              <div
                key={i}
                className={cn(
                  "max-w-[85%] rounded-2xl px-3 py-2 text-sm",
                  entra,
                  m.de === "yo" ? "self-end rounded-br-sm bg-primary text-primary-foreground" : "self-start rounded-bl-sm bg-muted",
                )}
              >
                {m.resumen ? (
                  <VerResumen r={m.resumen} />
                ) : m.lineas?.length ? (
                  <ul className={cn("grid gap-1", m.lineas.length > 1 && "list-disc pl-4")}>{m.lineas.map((l, j) => <li key={j}>{l}</li>)}</ul>
                ) : (
                  m.texto
                )}
              </div>
            ))}
            {cargando && <div className={cn("self-start rounded-2xl rounded-bl-sm bg-muted px-3 py-2 text-sm text-muted-foreground", entra)}>{cargando}</div>}
          </div>

          <div key={`${msgs.length}-${vista}`} ref={mostrar} className={cn("grid", fin || t ? "gap-2" : "gap-1", msgs.length > 0 && "mt-3")}>
            {fin ? (
              <>
                {otro && (
                  <button type="button" className={cn(conBorde, entra)} style={paso(0)} disabled={!!cargando} onClick={() => resumen(`Resumen del ${diaSemana.format(fecha(otro))}`, otro)}>
                    Resumen del {diaSemana.format(fecha(otro))}
                  </button>
                )}
                {link && (
                  <Link href={link.href} onClick={() => setOpen(false)} className={cn(conBorde, entra)} style={paso(otro ? 1 : 0)}>
                    Abrir {link.label}
                    <ChevronRight className="ml-auto size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden />
                  </Link>
                )}
                <button
                  type="button"
                  className={cn(conBorde, entra)}
                  style={paso((otro ? 1 : 0) + (link ? 1 : 0))}
                  disabled={!!cargando}
                  onClick={() => {
                    setFin(null);
                    setTema(null);
                  }}
                >
                  Otra pregunta
                </button>
              </>
            ) : t ? (
              <>
                <Button variant="ghost" className={cn("min-h-11 justify-self-start px-3", entra)} style={paso(0)} onClick={() => setTema(null)}>
                  <ChevronLeft strokeWidth={1.75} aria-hidden />
                  Temas
                </Button>
                <p className={cn("flex items-center gap-3 px-3 pt-1 text-[0.9375rem] font-semibold", entra)} style={paso(1)}>
                  <t.icon className="size-5" strokeWidth={1.75} aria-hidden />
                  {t.label}
                </p>
                {t.preguntas.map((p, i) => (
                  <button key={p.id} type="button" className={cn(conBorde, entra)} style={paso(i + 2)} onClick={() => tocar(p.id, p.label)}>
                    {p.label}
                  </button>
                ))}
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={cn(fila, entra, "bg-ref/15 font-medium text-[color-mix(in_oklab,var(--ref)_60%,black)] hover:bg-ref/25")}
                  onClick={() => tocar("revisar", "¿Qué reviso hoy?")}
                >
                  <TriangleAlert className="size-5" strokeWidth={1.75} aria-hidden />
                  ¿Qué reviso hoy?
                  <ChevronRight className="ml-auto size-4 opacity-60" strokeWidth={1.75} aria-hidden />
                </button>
                {TEMAS.map((x, i) => (
                  <button key={x.id} type="button" className={cn(fila, entra)} style={paso(i + 1)} onClick={() => setTema(x.id)}>
                    <x.icon className="size-5" strokeWidth={1.75} aria-hidden />
                    {x.label}
                    <ChevronRight className="ml-auto size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden />
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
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
