"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { diaLaboral } from "@/lib/reglas/asistencia";
import { money } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { diasPermitidos, type Corte, type Gasto } from "@/lib/caja";
import { CorteForm } from "./corte-form";
import { borrarFotoCaja, diaCorto } from "./foto-caja";
import { ValeForm } from "./vale-form";

const ESTADO = { pendiente: "Pendiente", aprobado: "Aprobado", rechazado: "Rechazado" } as const;

/** Vista del jefe de sala: corte del día, vale de tarjeta y sus vales de la semana. */
export function CajaJefe({
  restaurantId,
  hoy,
  timezone,
  cortes,
  vales,
}: {
  restaurantId: string;
  hoy: string;
  timezone: string;
  cortes: Corte[];
  vales: Gasto[];
}) {
  const router = useRouter();
  const [quitando, setQuitando] = useState<string | null>(null);
  const lock = useRef(false);
  const deHoy = cortes.find((c) => c.day === hoy);
  const dias = diasPermitidos(hoy);
  const rechazados = cortes.filter((c) => c.estado === "rechazado" && dias.includes(c.day));

  async function quitar(g: Gasto) {
    if (lock.current) return;
    lock.current = true;
    setQuitando(g.id);
    try {
      const { data, error } = await createClient().from("gastos").delete().eq("id", g.id).select("id");
      if (error || !data?.length) return void toast.error("No se pudo quitar el vale. Intenta de nuevo.");
      if (g.foto) borrarFotoCaja(g.foto);
      toast.success("Vale quitado.");
      router.refresh();
    } catch {
      toast.error("No se pudo quitar el vale. Intenta de nuevo.");
    } finally {
      lock.current = false;
      setQuitando(null);
    }
  }

  return (
    <div className="space-y-4">
      <section className="surface space-y-1 p-4" aria-labelledby="corte-hoy">
        <h2 id="corte-hoy" className="text-base font-semibold">Corte del día</h2>
        <p className="text-sm text-muted-foreground">
          {deHoy ? `${diaCorto(hoy)}: ${ESTADO[deHoy.estado]}` : `${diaCorto(hoy)}: todavía no lo envías.`}
        </p>
        {rechazados.map((c) => (
          <p key={c.id} className="text-sm text-destructive [overflow-wrap:anywhere]">
            {diaCorto(c.day)}, rechazado. Motivo: {(c.motivo ?? "").replace(/[.\s]+$/, "")}. Elige ese día abajo para mandarlo otra vez.
          </p>
        ))}
      </section>
      <CorteForm restaurantId={restaurantId} hoy={hoy} cortes={cortes} onEnviado={() => router.refresh()} />
      <ValeForm restaurantId={restaurantId} hoy={hoy} onGuardado={() => router.refresh()} />
      <section className="surface p-4" aria-labelledby="mis-vales">
        <h2 id="mis-vales" className="mb-2 text-base font-semibold">Mis vales recientes</h2>
        {vales.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no tienes vales recientes.</p>
        ) : (
          <ul className="divide-y">
            {vales.map((g) => (
              <li key={g.id} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{g.concepto}</p>
                  <p className="text-xs text-muted-foreground">{diaCorto(g.day)}</p>
                </div>
                <span className="text-sm font-medium tabular-nums">{money(g.monto)}</span>
                {diaLaboral(Date.parse(g.created_at), timezone) === hoy && (
                  <Button variant="destructive" className="min-h-11" onClick={() => quitar(g)} disabled={quitando !== null} aria-label={`Quitar vale ${g.concepto}`}>
                    Quitar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
