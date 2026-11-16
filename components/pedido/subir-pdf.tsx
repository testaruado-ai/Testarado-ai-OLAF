"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { dateEs, num } from "@/lib/format";
import { weekStart } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/client";
import { matchRows, parseLista, toPdfItems, type Match, type PdfItem } from "./lista-pdf";
import { ITEM_SELECT, toItem, type Item, type Product } from "./types";

type Review = { week: string; isCurrent: boolean; add: Match[]; had: number; missing: Match[] };

/** Lee una requisicion en PDF y agrega al pedido de esta semana los productos que aun no estan. Solo dueño y jefes. */
export function SubirPdf({
  restaurantId,
  orderId,
  orderWeek,
  timezone,
  catalog,
  items,
  onAdded,
}: {
  restaurantId: string;
  orderId: string;
  orderWeek: string;
  timezone: string;
  catalog: Product[];
  items: Item[];
  onAdded: (items: Item[]) => void;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);

  async function read(file: File) {
    setReading(true);
    let rows;
    try {
      // Build legacy: la moderna usa Promise.try y Uint8Array.toHex, que faltan en iOS < 18.2 y Chrome < 140.
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
      const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
      try {
        const doc = await task.promise;
        const pages: PdfItem[][] = [];
        for (let n = 1; n <= doc.numPages; n++) {
          const tc = await (await doc.getPage(n)).getTextContent();
          pages.push(toPdfItems(tc.items.filter((i) => "str" in i)));
        }
        rows = parseLista(pages);
      } finally {
        await task.destroy();
      }
    } catch {
      toast.error("No se pudo leer el PDF.");
      return;
    } finally {
      setReading(false);
    }
    if (!rows) {
      toast.error("Este PDF no parece una requisición (no tiene PRODUCTO y CANTIDAD).");
      return;
    }
    // Domingo = pedido de la semana que empieza: sumar un dia lo pasa al lunes siguiente; de lunes a sabado no cambia nada.
    const week = weekStart(new Date(Date.now() + 86_400_000), timezone);
    const isCurrent = week === orderWeek;
    const have = new Set(isCurrent ? items.map((i) => i.product_id) : []);
    const all = matchRows(rows, catalog);
    setReview({
      week,
      isCurrent,
      add: all.filter((m) => m.product && !have.has(m.product.id)),
      had: all.filter((m) => m.product && have.has(m.product.id)).length,
      missing: all.filter((m) => !m.product),
    });
  }

  async function save() {
    setBusy(true);
    try {
      await doSave();
    } finally {
      setBusy(false);
    }
  }

  async function doSave() {
    if (!review || !review.add.length) return;
    const supabase = createClient();
    let order = review.isCurrent ? orderId : null;
    if (!order) {
      const made = await supabase.from("orders").insert({ restaurant_id: restaurantId, week_start: review.week }).select("id").single();
      if (made.data) order = made.data.id;
      else if (made.error?.code === "23505") {
        // Otra persona la creo al mismo tiempo: se usa la existente.
        const found = await supabase.from("orders").select("id").eq("restaurant_id", restaurantId).eq("week_start", review.week).single();
        order = found.data?.id ?? null;
      }
    }
    // Garantia contra duplicados: order_items no tiene unique(order_id, product_id), asi que se relee la orden destino ahora.
    let rows = review.add;
    let res: { data: unknown[] | null; error: unknown } = { data: null, error: true };
    if (order) {
      const there = await supabase.from("order_items").select("product_id").eq("order_id", order);
      if (there.data) {
        const have = new Set(there.data.map((r) => r.product_id));
        rows = rows.filter((m) => !have.has(m.product!.id));
        res = rows.length
          ? await supabase
              .from("order_items")
              .insert(
                rows.map((m) => ({
                  restaurant_id: restaurantId,
                  order_id: order,
                  product_id: m.product!.id,
                  qty: m.qty,
                  unit: m.unit,
                  status: "pendiente",
                })),
              )
              .select(ITEM_SELECT)
          : { data: [], error: null };
      }
    }
    const { data, error } = res;
    if (error || !data) {
      toast.error("No se pudo guardar. Intenta de nuevo.");
      return;
    }
    if (review.isCurrent) onAdded(data.map(toItem));
    else router.refresh();
    toast(!data.length ? "Ya estaba todo en el pedido" : data.length === 1 ? "Se agregó 1 producto" : `Se agregaron ${data.length} productos`);
    setReview(null);
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) await read(file);
        }}
      />
      <Button type="button" variant="outline" className="min-h-11" disabled={reading} onClick={() => input.current?.click()}>
        {reading ? <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden /> : <FileUp strokeWidth={1.75} aria-hidden />}
        Subir PDF
      </Button>
      <Dialog open={!!review} onOpenChange={(o) => !o && !busy && setReview(null)}>
        <DialogContent className="glass max-h-[85dvh] overflow-y-auto sm:max-w-md">
          {review && (
            <>
              <DialogHeader>
                <DialogTitle>Leímos el PDF</DialogTitle>
                <DialogDescription>Pedido de la semana del {dateEs(review.week)}.</DialogDescription>
              </DialogHeader>
              <section className="grid gap-1.5">
                <h3 className="text-sm font-medium">Se agregan ({review.add.length})</h3>
                <ul className="surface divide-y divide-border">
                  {review.add.map((m) => (
                    <li key={m.product!.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <span className="min-w-0 [overflow-wrap:anywhere]">{m.product!.name}</span>
                      <span className="flex shrink-0 items-center gap-2 tabular-nums">
                        {m.unsure && <span className="rounded-full bg-down/12 px-1.5 text-[11px]">Revisar</span>}
                        {num(m.qty)} {m.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              <p className="text-sm text-muted-foreground">Ya estaban en el pedido: {review.had}</p>
              {review.missing.length > 0 && (
                <section className="grid gap-1.5">
                  <h3 className="text-sm font-medium">No están en el catálogo ({review.missing.length})</h3>
                  <ul className="text-sm text-muted-foreground">
                    {review.missing.map((m, i) => <li key={i}>{m.row.name}</li>)}
                  </ul>
                  <p className="text-xs text-muted-foreground">Agrégalos con «Agregar».</p>
                </section>
              )}
              <Button className="min-h-11" disabled={!review.add.length || busy} onClick={save}>
                {busy && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
                Agregar {review.add.length} al pedido
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
