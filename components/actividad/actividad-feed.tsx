"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { agrupar, areaNombre, diaLocal, frase, hora, type Evento } from "@/lib/actividad";
import { useRealtime } from "@/lib/realtime";

const AREAS = ["barra", "cocina", "limpieza", "sala", "loza"];
const TODAS = "todas";

export function ActividadFeed({ restaurantId, timezone, dia, vivo, eventos: inicial, nombres }: {
  restaurantId: string;
  timezone: string;
  dia: string;
  /** Es el dia de hoy: se agregan los eventos nuevos al llegar. */
  vivo: boolean;
  eventos: Evento[];
  nombres: Record<string, string>;
}) {
  const router = useRouter();
  const [eventos, setEventos] = useState(inicial);
  const [persona, setPersona] = useState(TODAS);
  const [area, setArea] = useState(TODAS);
  // Al cambiar de dia la pagina manda otros eventos: se reinicia el estado (patron de React, sin efecto).
  const [prev, setPrev] = useState(inicial);
  if (prev !== inicial) {
    setPrev(inicial);
    setEventos(inicial);
  }

  useRealtime("actividad", restaurantId, (p) => {
    if (!vivo || p.eventType !== "INSERT") return;
    const e = p.new as Evento;
    // Evento de otro dia con "hoy" en pantalla: pasó la medianoche, la pagina debe recalcular "hoy".
    if (diaLocal(e.at, timezone) !== dia) return router.refresh();
    setEventos((cur) => (cur.some((x) => x.id === e.id) ? cur : [e, ...cur].sort((a, b) => b.at.localeCompare(a.at))));
  }, () => router.refresh());

  const nombre = (id: string | null) => (id ? (nombres[id] ?? "Alguien") : "Sistema");
  const personas = [
    { value: TODAS, label: "Todas las personas" },
    ...[...new Set(eventos.map((e) => e.actor).filter((a): a is string => !!a))].map((id) => ({ value: id, label: nombre(id) })),
  ];
  const areas = AREAS.filter((a) => eventos.some((e) => e.area === a));
  const grupos = useMemo(
    () => agrupar(eventos.filter((e) => (persona === TODAS || e.actor === persona) && (area === TODAS || e.area === area))),
    [eventos, persona, area],
  );

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select items={personas} value={persona} onValueChange={(v) => setPersona(v ?? TODAS)}>
          <SelectTrigger className="min-h-11 w-full sm:w-64" aria-label="Persona"><SelectValue /></SelectTrigger>
          <SelectContent>
            {personas.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Área">
          {[TODAS, ...areas].map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={area === a}
              onClick={() => setArea(a)}
              className="min-h-11 rounded-full border px-4 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-brand aria-pressed:bg-cream/70 aria-pressed:font-medium aria-pressed:text-brand"
            >
              {a === TODAS ? "Todas" : areaNombre(a)}
            </button>
          ))}
        </div>
      </div>
      {grupos.length === 0 ? (
        <p className="surface px-4 py-6 text-sm text-muted-foreground">Todavía no hay actividad {vivo ? "hoy" : "ese día"}.</p>
      ) : (
        <ul className="surface divide-y overflow-hidden">
          {grupos.map((g) => (
            <li key={g.ids[0]} className="flex min-h-11 items-start gap-3 px-4 py-3 text-sm">
              <span className="w-24 shrink-0 text-muted-foreground tabular-nums">
                {g.n > 1 ? `${hora(g.desde, timezone)}–${hora(g.hasta, timezone)}` : hora(g.hasta, timezone)}
              </span>
              <span className="min-w-0 flex-1">
                <b className="font-semibold">{nombre(g.actor)}</b> {frase(g)}
              </span>
              {g.delicado && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-ref" role="img" aria-label="Delicado" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
