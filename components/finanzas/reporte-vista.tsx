"use client";

import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PdfReady } from "@/components/vinos/pdf-ready";
import { diaCorto } from "@/components/caja/foto-caja";
import { money, pct } from "@/lib/format";
import type { Brand } from "@/lib/tenant";
import { cambioTxt, costos, faltanBebidasTxt, resumenLinea, SEMANA_EN_CURSO, valorDia, type Reporte } from "./reporte";

const GOLD = "bg-ref/15 text-[color-mix(in_oklab,var(--ref)_60%,black)]";

const Fila = ({ label, valor, fuerte }: { label: string; valor: string; fuerte?: boolean }) => (
  <div className={`flex items-baseline justify-between gap-3 py-1.5 text-sm tabular-nums ${fuerte ? "font-medium" : ""}`}>
    <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
    <span className="shrink-0">{valor}</span>
  </div>
);

const Tarjeta = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <section className="surface p-4">
    <h3 className="mb-1 text-sm font-medium text-muted-foreground">{titulo}</h3>
    {children}
  </section>
);

export function ReporteVista({ reporte: r, enCurso, rango, restaurantName, brand }: { reporte: Reporte; enCurso: boolean; rango: string; restaurantName: string; brand: Brand }) {
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const i = r.indicadores;
  const faltan = r.venta.faltan === 1 ? "Falta 1 día de venta" : `Faltan ${r.venta.faltan} días de venta`;

  async function descargar() {
    setBusy(true);
    try {
      // react-pdf se carga solo aqui para no entrar al bundle inicial.
      const [{ reportePdfFile }, { registerPdfFonts }] = await Promise.all([import("./reporte-pdf"), import("@/lib/pdf-fonts")]);
      registerPdfFonts("/fonts");
      setFile(await reportePdfFile({ restaurant: restaurantName, brand, rango, reporte: r, enCurso }));
    } catch {
      toast.error("No se pudo crear el PDF. Intenta de nuevo.");
    }
    setBusy(false);
  }

  return (
    <div className="grid gap-3 p-3">
      {enCurso && <p className={`rounded-xl px-3 py-2 text-sm ${GOLD}`}>{SEMANA_EN_CURSO}</p>}
      {r.venta.faltan > 0 && (
        <p className={`flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${GOLD}`}>
          <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          {faltan}
        </p>
      )}

      <Tarjeta titulo="Resumen">
        <p className="text-sm tabular-nums [overflow-wrap:anywhere]">{resumenLinea(r)}</p>
      </Tarjeta>

      <Tarjeta titulo="Venta por día">
        <Fila label="Venta de la semana" valor={money(r.venta.total)} fuerte />
        {r.venta.cambioPct !== null && <p className="pb-1 text-xs text-muted-foreground tabular-nums">{`${cambioTxt(r.venta.cambioPct)} vs semana anterior`}</p>}
        {r.venta.porDia.map((d) => <Fila key={d.day} label={diaCorto(d.day)} valor={valorDia(d)} />)}
      </Tarjeta>

      <Tarjeta titulo="Gastos">
        {r.gastos.categorias.map((c) => <Fila key={c.categoria} label={c.categoria} valor={money(c.total)} />)}
        {r.gastos.vales.gastos.length > 0 && <Fila label="Vales de tarjeta" valor={money(r.gastos.vales.total)} />}
        <Fila label="Total gastos" valor={money(r.gastos.total)} fuerte />
      </Tarjeta>

      <Tarjeta titulo="Nómina">
        <Fila label="Sueldos" valor={money(r.nomina.sueldos)} />
        <Fila label="Propinas repartidas" valor={money(r.nomina.propinas)} />
      </Tarjeta>

      <Tarjeta titulo="Indicadores">
        {i.faltanBebidas > 0 && (
          <p className={`my-1 flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${GOLD}`}>
            <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
            {faltanBebidasTxt(i.faltanBebidas)}
          </p>
        )}
        {costos(i).map((c) => (
          <div key={c.label}>
            <Fila label={c.label} valor={pct(c.valor)} fuerte={!!c.pasa} />
            {c.meta && <p className="-mt-1 pb-1 text-xs text-muted-foreground">{c.meta}</p>}
            {c.pasa && (
              <p className="flex items-start gap-1.5 pb-1.5 text-sm font-medium text-destructive">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                {c.pasa}
              </p>
            )}
          </div>
        ))}
        <Fila label="Nómina" valor={pct(i.nomina)} />
        <Fila label="Utilidad estimada" valor={`${money(i.utilidad)} · ${pct(i.utilidadPct)}`} fuerte />
      </Tarjeta>

      <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={descargar}>
        {busy ? "Creando PDF…" : "Descargar PDF"}
      </Button>
      {file && <PdfReady file={file} title="Reporte listo" whatsapp={`Reporte de la semana del ${rango}`} onClose={() => setFile(null)} />}
    </div>
  );
}
