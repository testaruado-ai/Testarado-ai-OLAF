"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { renglonHistorial } from "./tareas";
import type { DiaTareas, Movimiento } from "./types";

/** `version` sube tras cada marca o paso, para volver a leer. */
export function Historial({ restaurantId, d, tz, version }: { restaurantId: string; d: DiaTareas; tz: string; version: number }) {
  const area = d.area;
  const day = d.day;
  const clave = `${restaurantId}|${area}|${day}|${version}`;
  // El resultado lleva su clave: si ya no coincide (cambio de area, dia o version), no se muestra lo anterior.
  const [res, setRes] = useState<{ clave: string; movs: Movimiento[] | null } | null>(null);
  const actual = res?.clave === clave ? res : null;
  const movs = actual?.movs ?? null;
  const fallo = !!actual && actual.movs === null;

  useEffect(() => {
    let vigente = true;
    createClient()
      .rpc("historial_tareas", { p_restaurant: restaurantId, p_area: area, p_day: day })
      .then(({ data, error }) => { if (vigente) setRes({ clave, movs: error ? null : ((data as unknown as Movimiento[] | null) ?? []) }); }, () => { if (vigente) setRes({ clave, movs: null }); });
    return () => { vigente = false; };
  }, [restaurantId, area, day, version, clave]);

  return (
    <section className="surface p-4">
      <h2 className="text-sm font-semibold">Historial</h2>
      {fallo && <p className="mt-2 text-sm text-muted-foreground">No se pudo cargar el historial.</p>}
      {movs && movs.length === 0 && <p className="mt-2 text-sm text-muted-foreground">Todavía no hay movimientos este día.</p>}
      <ul className="mt-2 space-y-1">
        {movs?.map((m, i) => <li key={i} className="text-sm">{renglonHistorial(m, tz)}</li>)}
      </ul>
    </section>
  );
}
