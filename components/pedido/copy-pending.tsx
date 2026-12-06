"use client";

import { useMemo, useState } from "react";
import { ClipboardCopy, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { num } from "@/lib/format";
import { pendingBySupplier, waLink } from "@/lib/reglas/pedido";
import type { Item, Supplier } from "./types";

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Copiado");
  } catch {
    toast.error("No se pudo copiar. Selecciona el texto y cópialo.");
  }
}

/** Pendientes del area agrupados por proveedor, listos para pegar en WhatsApp. */
export function CopyPending({
  title,
  items,
  suppliers,
  canEdit,
  onMarkOrdered,
  onOpen,
}: {
  title: string;
  items: Item[];
  suppliers: Supplier[];
  canEdit: boolean;
  onMarkOrdered: (itemIds: string[]) => Promise<boolean>;
  /** Al abrir se relee el pedido: lo que alguien quitó desde otro dispositivo no llega en vivo y saldría en el mensaje. */
  onOpen?: () => void;
}) {
  // Proveedores a los que ya se les abrio WhatsApp, con los renglones del mensaje; ahi aparece "Marcar como pedido".
  // Se guardan al mandar: un pendiente que llegue despues no se marca sin haberse mandado.
  const [sent, setSent] = useState<Map<string, string[]>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const blocks = useMemo(
    () =>
      pendingBySupplier(
        title,
        items.map((i) => ({ name: i.name, qty: num(i.qty), unit: i.unit, section: i.section, supplierId: i.supplier_id, supplier: suppliers.find((s) => s.id === i.supplier_id)?.name ?? null })),
      ),
    [title, items, suppliers],
  );

  return (
    <Dialog onOpenChange={(open) => (open ? onOpen?.() : setSent(new Map()))}>
      <DialogTrigger render={<Button variant="outline" className="min-h-11" />}>
        <ClipboardCopy strokeWidth={1.75} aria-hidden />
        Copiar pendientes
      </DialogTrigger>
      <DialogContent className="glass max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Copiar pendientes</DialogTitle>
          <DialogDescription>{blocks.length ? "Un mensaje por proveedor." : "No hay pendientes en esta área."}</DialogDescription>
        </DialogHeader>
        {blocks.length > 1 && (
          <Button className="min-h-11" onClick={() => copy(blocks.map((b) => b.text).join("\n\n"))}>
            Copiar todo
          </Button>
        )}
        {blocks.map((b) => {
          const ids = items.filter((i) => i.supplier_id === b.supplierId).map((i) => i.id);
          const saved = b.supplierId ? sent.get(b.supplierId) : undefined;
          const phone = suppliers.find((s) => s.id === b.supplierId)?.phone ?? null;
          const link = b.supplierId ? waLink(phone, b.text) : null;
          return (
          <section key={b.supplierId ?? b.supplier} className="rounded-xl border border-border bg-white/70 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="font-medium">{b.supplier}</h3>
              <Button size="sm" variant="outline" className="min-h-11" onClick={() => copy(b.text)}>
                Copiar
              </Button>
            </div>
            <pre className="font-sans text-sm whitespace-pre-wrap text-muted-foreground">{b.text}</pre>
            {canEdit && b.supplierId && (
              <div className="mt-3 grid gap-2">
                {link ? (
                  <Button
                    className="min-h-11"
                    onClick={() => {
                      window.open(link, "_blank", "noopener");
                      setSent((prev) => new Map(prev).set(b.supplierId!, ids));
                    }}
                  >
                    <MessageCircle strokeWidth={1.75} aria-hidden />
                    Mandar por WhatsApp
                  </Button>
                ) : (
                  <p className="text-sm text-muted-foreground">Agrega su teléfono en Proveedores</p>
                )}
                {link && saved && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm">¿Ya lo mandaste?</p>
                    <Button
                      variant="outline"
                      className="min-h-11"
                      disabled={busy === b.supplierId}
                      onClick={async () => {
                        setBusy(b.supplierId);
                        const ok = await onMarkOrdered(saved);
                        setBusy(null);
                        if (ok) setSent((prev) => { const n = new Map(prev); n.delete(b.supplierId!); return n; });
                      }}
                    >
                      Marcar {saved.length} como pedido
                    </Button>
                  </div>
                )}
              </div>
            )}
          </section>
          );
        })}
      </DialogContent>
    </Dialog>
  );
}
