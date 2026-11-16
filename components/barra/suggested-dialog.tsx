"use client";

import { useState } from "react";
import { ListPlus, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { num } from "@/lib/format";
import type { Addable } from "./board";

export function SuggestedDialog({ items, onConfirm }: { items: Addable[]; onConfirm: () => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  async function confirm() {
    setPending(true);
    const ok = await onConfirm();
    setPending(false);
    if (ok) setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button className="min-h-11 w-full sm:w-auto" hidden={items.length === 0} />}>
        <ListPlus strokeWidth={1.75} aria-hidden />
        Pasar {items.length} al pedido
      </DialogTrigger>
      <DialogContent className="glass max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Pasar sugeridos al pedido</DialogTitle>
          <DialogDescription>Entran como &quot;Falta pedir&quot; en Pedido, pestaña Barra. Los que ya están no se repiten.</DialogDescription>
        </DialogHeader>
        <ul className="max-h-[50dvh] divide-y divide-border overflow-y-auto">
          {items.map(({ p, qty }) => (
            <li key={p.id} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 [overflow-wrap:anywhere]">{p.name}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">{num(qty)} {p.purchase_unit ?? p.unit}</span>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" className="min-h-11" />}>Cancelar</DialogClose>
          <Button className="min-h-11" onClick={confirm} disabled={pending}>
            {pending && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
            Agregar {items.length} al pedido
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
