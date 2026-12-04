"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { borrarFotoCaja, diaCorto } from "@/components/caja/foto-caja";
import { ValeForm } from "@/components/caja/vale-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Gasto } from "@/lib/caja";
import { money } from "@/lib/format";
import { useRealtime } from "@/lib/realtime";
import { diaLaboral } from "@/lib/reglas/asistencia";
import { createClient } from "@/lib/supabase/client";

/**
 * "Subir factura" en Barra (Andrés, 4 dic): guarda la foto de la factura de licor con su proveedor y su monto como
 * gasto de "Proveedores de barra"; el dueño la ve en Caja › Gastos. No mueve el inventario: los licores se cuentan a mano.
 */
export function FacturaLicor({ restaurantId, hoy, timezone, recientes }: { restaurantId: string; hoy: string; timezone: string; recientes: Gasto[] }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [quitando, setQuitando] = useState<string | null>(null);
  const lock = useRef(false);
  // En vivo: la actividad de una factura llega a quien manda en barra (0058). Si el dueño quita una desde Caja, la lista se entera.
  useRealtime("actividad", restaurantId, (p) => String((p.new as { tipo?: unknown } | null)?.tipo).startsWith("gasto") && router.refresh(), () => router.refresh());

  async function quitar(g: Gasto) {
    if (lock.current) return;
    lock.current = true;
    setQuitando(g.id);
    try {
      const { data, error } = await createClient().from("gastos").delete().eq("id", g.id).select("id");
      if (error) return void toast.error("No se pudo quitar la factura. Intenta de nuevo.");
      if (!data.length) {
        router.refresh(); // ya no estaba (la quitó el dueño) o ya pasó el día
        return void toast.error("Esa factura ya no se puede quitar desde aquí.");
      }
      if (g.foto) borrarFotoCaja(g.foto);
      toast.success("Factura quitada.");
      router.refresh();
    } catch {
      toast.error("No se pudo quitar la factura. Intenta de nuevo.");
    } finally {
      lock.current = false;
      setQuitando(null);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" className="min-h-11" onClick={() => setAbierto(true)}>
        <ReceiptText strokeWidth={1.75} aria-hidden />
        Subir factura
      </Button>
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent className="glass max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Factura de licor</DialogTitle>
            <DialogDescription>Guarda la factura y su monto para Andrés. Los licores se agregan a mano en el conteo.</DialogDescription>
          </DialogHeader>
          <ValeForm
            tipo="factura"
            restaurantId={restaurantId}
            hoy={hoy}
            onGuardado={() => {
              setAbierto(false);
              router.refresh();
            }}
          />
          {recientes.length > 0 && (
            <section aria-labelledby="facturas-recientes">
              <h3 id="facturas-recientes" className="mb-1 text-sm font-semibold">Mis facturas recientes</h3>
              <ul className="divide-y">
                {recientes.map((g) => (
                  <li key={g.id} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{g.concepto}</p>
                      <p className="text-xs text-muted-foreground">{diaCorto(g.day)}</p>
                    </div>
                    <span className="text-sm font-medium tabular-nums">{money(g.monto)}</span>
                    {diaLaboral(Date.parse(g.created_at), timezone) === hoy && (
                      <Button variant="destructive" className="min-h-11" onClick={() => quitar(g)} disabled={quitando !== null} aria-label={`Quitar factura ${g.concepto}`}>
                        Quitar
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
