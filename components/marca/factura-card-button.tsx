"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PdfReady } from "@/components/vinos/pdf-ready";
import type { Brand } from "@/lib/tenant";

/** El PDF y `qrcode` se bajan al tocar, no con la pagina; el dialogo PdfReady comparte/descarga con el archivo ya armado. */
export function FacturaCardButton({ restaurant, brand }: { restaurant: string; brand: Brand }) {
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  async function build() {
    setBusy(true);
    try {
      const { facturaCardFile } = await import("./factura-card-pdf");
      setFile(await facturaCardFile(restaurant, brand));
    } catch {
      toast.error("No se pudo crear la tarjeta. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="outline" className="min-h-11 self-start" onClick={build} disabled={busy}>
        <Download strokeWidth={1.75} aria-hidden />
        {busy ? "Creando tarjeta…" : "Descargar tarjeta de factura"}
      </Button>
      {file && <PdfReady file={file} title="Tarjeta lista" onClose={() => setFile(null)} />}
    </>
  );
}
