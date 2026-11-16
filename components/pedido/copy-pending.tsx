"use client";

import { useMemo } from "react";
import { ClipboardCopy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { num } from "@/lib/format";
import { pendingBySupplier } from "@/lib/reglas/pedido";
import type { Item } from "./types";

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Copiado");
  } catch {
    toast.error("No se pudo copiar. Selecciona el texto y cópialo.");
  }
}

/** Pendientes del area agrupados por proveedor, listos para pegar en WhatsApp. */
export function CopyPending({ title, items }: { title: string; items: Item[] }) {
  const blocks = useMemo(
    () =>
      pendingBySupplier(
        title,
        items.map((i) => ({ name: i.name, qty: num(i.qty), unit: i.unit, section: i.section, supplier: i.supplier })),
      ),
    [title, items],
  );

  return (
    <Dialog>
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
        {blocks.map((b) => (
          <section key={b.supplier} className="rounded-xl border border-border bg-white/70 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="font-medium">{b.supplier}</h3>
              <Button size="sm" variant="outline" className="min-h-11" onClick={() => copy(b.text)}>
                Copiar
              </Button>
            </div>
            <pre className="font-sans text-sm whitespace-pre-wrap text-muted-foreground">{b.text}</pre>
          </section>
        ))}
      </DialogContent>
    </Dialog>
  );
}
