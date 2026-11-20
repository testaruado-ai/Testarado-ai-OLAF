"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PdfReady } from "@/components/vinos/pdf-ready";
import type { Gasto } from "@/lib/caja";
import { weekDays } from "@/lib/reglas/semana";
import type { Brand } from "@/lib/tenant";
import { diaCorto } from "./foto-caja";

export function DescargarGastos({ semana, restaurant, gastos }: { semana: string; restaurant: { name: string; brand: Brand }; gastos: Gasto[] }) {
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  async function descargar() {
    setBusy(true);
    try {
      // react-pdf se carga solo aqui para no entrar al bundle inicial.
      const [{ pdf }, { GastosPdf }, { registerPdfFonts }] = await Promise.all([import("@react-pdf/renderer"), import("./gastos-pdf"), import("@/lib/pdf-fonts")]);
      registerPdfFonts("/fonts");
      const blob = await pdf(<GastosPdf restaurant={restaurant} semana={semana} gastos={gastos} />).toBlob();
      setFile(new File([blob], `gastos-${semana}.pdf`, { type: "application/pdf" }));
    } catch {
      toast.error("No se pudo crear el PDF. Intenta de nuevo.");
    }
    setBusy(false);
  }

  const dias = weekDays(semana);
  return (
    <>
      <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={descargar}>
        {busy ? "Creando PDF…" : "Descargar PDF"}
      </Button>
      {file && (
        <PdfReady file={file} title="Gastos listos" whatsapp={`Gastos de la semana del ${diaCorto(dias[0])} al ${diaCorto(dias[6])}`} onClose={() => setFile(null)} />
      )}
    </>
  );
}
