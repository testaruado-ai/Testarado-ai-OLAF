"use client";

import { useState } from "react";
import { Share2 } from "lucide-react";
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
      <Button className="min-h-11" onClick={build} disabled={busy}>
        <Share2 strokeWidth={1.75} aria-hidden />
        {busy ? "Creando tarjeta…" : "Compartir o descargar"}
      </Button>
      {file && (
        <PdfReady
          file={file}
          title="Tarjeta de factura lista"
          whatsapp={`Tarjeta de factura de ${restaurant}, para imprimir y poner en las mesas. El QR abre un correo a ${brand.billing_email}.`}
          onClose={() => setFile(null)}
        />
      )}
    </>
  );
}
