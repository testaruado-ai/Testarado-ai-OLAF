"use client";

import { useMemo, useRef, useState } from "react";
import { FileUp, LoaderCircle, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { dateEs, num } from "@/lib/format";
import { forgotten, learn, MIN_WEEKS, outliers } from "@/lib/reglas/pedido";
import { MAX_PDF } from "@/app/api/pedido/leer-barra/reglas";
import { createClient } from "@/lib/supabase/client";
import { ACEPTA, fotoDirecta, tipoLegible } from "@/lib/archivos";
import { reducirFoto } from "@/components/tareas/foto";
import { cantidadValida, filasDesdeIA, matchRows, parseLista, toPdfItems, type Match, type PdfItem } from "./lista-pdf";
import { TONES } from "./tones";
import { addToOrder } from "./orden";
import { AREAS, type Area, type Item, type Product } from "./types";

// orig: cantidad leida del PDF por producto (para deshacer «Usar»).
// ia: lo leyó la IA (sin rows del lector local).
type Review = { add: Match[]; had: number; missing: Match[]; orig: Record<string, number>; other?: string; ia: boolean };

/** Lee el pedido (PDF, foto o .md) y agrega al pedido de esta semana los productos que aun no estan. Solo dueño y jefes. */
export function SubirPdf({
  restaurantId,
  slug,
  getOrderId,
  week,
  area,
  learned,
  catalog,
  allProducts,
  items,
  onAdded,
}: {
  restaurantId: string;
  slug: string;
  getOrderId: () => Promise<string | null>;
  week: string;
  area: Area;
  learned: ReturnType<typeof learn>;
  catalog: Product[];
  allProducts: Product[];
  items: Item[];
  onAdded: (items: Item[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const weeks = learned.weeksByArea[area];

  const checks = useMemo(() => {
    if (!review || weeks < MIN_WEEKS) return { odd: [], lost: [] };
    const odd = outliers(review.add.map((m) => ({ product_id: m.product!.id, qty: review.orig[m.product!.id], unit: m.unit })), learned.stats);
    const present = new Set([...review.add.map((m) => m.product!.id), ...items.map((i) => i.product_id)]);
    return { odd, lost: forgotten(area, learned.weeksByArea, learned.stats, present).filter((f) => catalog.some((p) => p.id === f.product_id)) };
  }, [review, weeks, learned, area, items, catalog]);
  const extra = checks.lost.filter((f) => picked.has(f.product_id));

  /** La requisición de cocina o limpieza en PDF, sin IA; null si no tiene PRODUCTO y CANTIDAD. */
  async function leerLocal(file: File) {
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
      return parseLista(pages);
    } finally {
      await task.destroy();
    }
  }

  /** Lo lee la IA: el inventario de barra, una foto, un .md o un PDF con otro formato. Devuelve las filas o el error. */
  async function leerConIA(file: File, tipo: string): Promise<Match[] | string> {
    const reducir = tipo.startsWith("image/") && (file.size > MAX_PDF || !fotoDirecta(file));
    const archivo = reducir ? await reducirFoto(file, 2000).catch(() => null) : new Blob([file], { type: tipo });
    if (!archivo) return "No se pudo abrir esa foto. Tómala de nuevo o envíala como JPG.";
    if (archivo.size > MAX_PDF) return "Sube un archivo de 4 MB o menos.";
    const body = new FormData();
    body.set("slug", slug);
    body.set("area", area);
    body.set("archivo", archivo, reducir ? "pedido.jpg" : file.name);
    const res = await fetch("/api/pedido/leer-barra", { method: "POST", body });
    if (res.redirected) return "Tu sesión se cerró. Vuelve a entrar.";
    const json = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(json?.productos)) return json?.error ?? "No se pudo leer el archivo. Intenta de nuevo.";
    return filasDesdeIA(json.productos, catalog);
  }

  async function read(file: File) {
    const tipo = tipoLegible(file);
    if (!tipo) return void toast.error("Ese archivo no se puede leer: sube un PDF, una foto o un .md.");
    setReading(true);
    let all: Match[] | null = null;
    let rows: ReturnType<typeof parseLista> = null;
    try {
      // Cocina y limpieza en PDF se leen aquí, gratis; si no tiene el formato de siempre, lo lee la IA.
      if (area !== "barra" && tipo === "application/pdf") {
        rows = await leerLocal(file).catch(() => null);
        if (rows) all = matchRows(rows, catalog);
      }
      if (!all) {
        const r = await leerConIA(file, tipo);
        if (typeof r === "string") return void toast.error(r);
        all = r;
      }
    } catch {
      toast.error("No se pudo leer el archivo. Intenta de nuevo.");
      return;
    } finally {
      setReading(false);
    }
    const have = new Set(items.map((i) => i.product_id));
    const add = all.filter((m) => m.product && !have.has(m.product.id));
    // Si casi nada cuadra con esta área, quizá el PDF es de la otra (solo con el lector de texto).
    let other: string | undefined;
    if (rows && all.filter((m) => m.product).length * 2 < rows.length) {
      for (const a of ["cocina", "limpieza"] as const) {
        if (a !== area && matchRows(rows, allProducts.filter((p) => p.area === a)).filter((m) => m.product).length * 2 > rows.length)
          other = AREAS.find((x) => x.key === a)!.label;
      }
    }
    setPicked(new Set());
    setReview({
      other,
      ia: !rows,
      add,
      orig: Object.fromEntries(add.map((m) => [m.product!.id, m.qty])),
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
    if (!review || !(review.add.length + extra.length)) return;
    const orderId = await getOrderId();
    const data = orderId
      ? await addToOrder(createClient(), restaurantId, orderId, [
          ...review.add.map((m) => ({ product_id: m.product!.id, qty: m.qty, unit: m.unit, status: "pendiente" as const, from_week: null })),
          ...extra.map((f) => ({ ...f, status: "pendiente" as const, from_week: null })),
        ])
      : null;
    if (!data) {
      toast.error("No se pudo guardar. Intenta de nuevo.");
      return;
    }
    onAdded(data);
    toast(!data.length ? "Ya estaba todo en el pedido" : data.length === 1 ? "Se agregó 1 producto" : `Se agregaron ${data.length} productos`);
    setReview(null);
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={ACEPTA}
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) await read(file);
        }}
      />
      <Button type="button" variant="outline" className="min-h-11" disabled={reading} onClick={() => input.current?.click()}>
        {reading ? <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden /> : <FileUp strokeWidth={1.75} aria-hidden />}
        {reading ? "Leyendo…" : "Subir pedido"}
      </Button>
      <Dialog open={!!review} onOpenChange={(o) => !o && !busy && setReview(null)}>
        <DialogContent className="glass max-h-[85dvh] overflow-y-auto sm:max-w-md">
          {review && (
            <>
              <DialogHeader>
                <DialogTitle>Leímos el pedido</DialogTitle>
                <DialogDescription>Pedido de la semana del {dateEs(week)}.</DialogDescription>
              </DialogHeader>
              {review.ia && <p className="text-sm text-muted-foreground">Lo leyó la IA: revisa antes de agregar.</p>}
              {review.other && (
                <p className={`rounded-xl p-3 text-sm ${TONES.down}`}>
                  Este PDF parece de {review.other}. Cámbiate a la pestaña {review.other} y vuelve a subirlo.
                </p>
              )}
              <section className="grid gap-1.5">
                <h3 className="text-sm font-medium">Se agregan ({review.add.length})</h3>
                <ul className="surface divide-y divide-border">
                  {review.add.map((m) => (
                    <li key={m.product!.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        {m.product!.name}
                        {review.ia && m.row.name.trim().toLowerCase() !== m.product!.name.trim().toLowerCase() && (
                          <span className="block text-xs text-muted-foreground">En el archivo: {m.row.name}</span>
                        )}
                        {review.ia && m.product!.unit && m.unit !== m.product!.unit && (
                          <span className="block text-xs text-muted-foreground">En el catálogo va en {m.product!.unit}</span>
                        )}
                      </span>
                      <span className="flex shrink-0 items-center gap-2 tabular-nums">
                        {m.unsure && <span className="rounded-full bg-down/12 px-1.5 text-[11px]">Revisar</span>}
                        {/* La lectura puede venir mal: la cantidad se corrige aquí y el renglón se puede quitar antes de guardar. */}
                        <input
                          key={m.qty}
                          className="h-11 w-16 rounded-lg border border-input bg-white px-2 text-right text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                          inputMode="decimal"
                          defaultValue={String(m.qty)}
                          aria-label={`Cantidad de ${m.product!.name}`}
                          onFocus={(e) => e.currentTarget.select()}
                          onBlur={(e) => {
                            if (e.currentTarget.value === String(m.qty)) return; // no la tocó
                            const n = cantidadValida(e.currentTarget.value);
                            if (n === null) {
                              e.currentTarget.value = String(m.qty);
                              return void toast.error("Escribe una cantidad mayor que 0, por ejemplo 2 o 1.5.");
                            }
                            if (n !== m.qty) setReview({ ...review, add: review.add.map((x) => (x === m ? { ...x, qty: n } : x)) });
                          }}
                        />
                        {m.unit}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-11 shrink-0"
                          aria-label={`Quitar ${m.product!.name}`}
                          onClick={() => setReview({ ...review, add: review.add.filter((x) => x !== m) })}
                        >
                          <X strokeWidth={1.75} aria-hidden />
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
              {weeks < MIN_WEEKS ? (
                <p className="text-sm text-muted-foreground">El sistema aprende con cada semana: lleva {weeks} de {MIN_WEEKS}</p>
              ) : (
                <>
                  {checks.odd.length > 0 && (
                    <section className="grid gap-1.5">
                      <h3 className="text-sm font-medium">Revisa estos</h3>
                      <ul className="surface divide-y divide-border">
                        {checks.odd.map((o) => {
                          const m = review.add.find((x) => x.product!.id === o.product_id)!;
                          const orig = review.orig[o.product_id];
                          const used = m.qty !== orig;
                          return (
                            <li key={o.product_id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                              <span className="min-w-0 [overflow-wrap:anywhere]">
                                {m.product!.name}: {num(orig)} {m.unit} (sueles pedir {num(o.normal)})
                              </span>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="min-h-11 shrink-0"
                                onClick={() => setReview({ ...review, add: review.add.map((x) => (x === m ? { ...x, qty: used ? orig : o.normal } : x)) })}
                              >
                                {used ? "Deshacer" : `Usar ${num(o.normal)}`}
                              </Button>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  )}
                  {checks.lost.length > 0 && (
                    <section className="grid gap-1.5">
                      <h3 className="text-sm font-medium">¿Se te pasó?</h3>
                      <ul className="surface divide-y divide-border">
                        {checks.lost.map((f) => (
                          <li key={f.product_id}>
                            <label className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm">
                              <input
                                type="checkbox"
                                className="size-4 shrink-0"
                                checked={picked.has(f.product_id)}
                                onChange={(e) =>
                                  setPicked((prev) => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(f.product_id);
                                    else next.delete(f.product_id);
                                    return next;
                                  })
                                }
                              />
                              <span className="min-w-0 [overflow-wrap:anywhere]">
                                {catalog.find((p) => p.id === f.product_id)!.name} — {num(f.qty)} {f.unit}
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </>
              )}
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
              <Button className="min-h-11" disabled={!(review.add.length + extra.length) || busy} onClick={save}>
                {busy && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
                Agregar {review.add.length + extra.length} al pedido
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
