"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardCopy, ClipboardList, Grape, History, Minus, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { money, num } from "@/lib/format";
import { todayIso } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/client";
import type { Brand } from "@/lib/tenant";
import { noBottles, savedOrderLines, wineDetail, type DocLine, type SavedOrder } from "./order-doc";
import { OrderHistory } from "./order-history";
import { PdfReady } from "./pdf-ready";
import { COLORS, orderText } from "./order-text";
import type { Wine } from "./types";

type Supplier = { id: string; name: string; email: string | null; phone: string | null };
type Ready = { file: File; iso: string; email: string | null };
type CostedWine = Wine & { cost: number };

export function WineOrder({ restaurantId, timezone, suppliers, allSuppliers, defaultSupplierId, wines, canEdit, brand, restaurantName, orders }: {
  restaurantId: string;
  timezone: string;
  suppliers: Supplier[];
  /** Todos los proveedores: el historial puede mencionar uno que ya no tiene vinos con costo. */
  allSuppliers: Supplier[];
  /** Proveedor del ultimo pedido de vinos; si ya no tiene vinos con costo, el primero. */
  defaultSupplierId: string | null;
  wines: Wine[];
  canEdit: boolean;
  brand: Brand;
  restaurantName: string;
  orders: SavedOrder[];
}) {
  const router = useRouter();
  const [supplierId, setSupplierId] = useState(() => (suppliers.find((s) => s.id === defaultSupplierId) ?? suppliers[0])?.id ?? "");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<Ready | null>(null);
  // Tres pestañas y un color a la vez: Andrés no baja por toda la lista para guardar (pedido de Alex, 2026-11-22).
  const [tab, setTab] = useState("vinos");
  const [color, setColor] = useState<string>("");
  const supplier = suppliers.find((s) => s.id === supplierId);

  const options = useMemo(
    () => wines.filter((w): w is CostedWine => w.supplier_id === supplierId && w.cost != null),
    [wines, supplierId],
  );
  const lines = useMemo(
    () => options.filter((w) => (qty[w.id] ?? 0) > 0).map((w) => ({ ...w, qty: qty[w.id] })),
    [options, qty],
  );
  const colors = COLORS.filter((c) => options.some((w) => w.color === c.key));
  // Si el color elegido no tiene vinos de este proveedor, se ve el primero que sí tenga.
  const shownColor = colors.some((c) => c.key === color) ? color : (colors[0]?.key ?? "");
  const bottles = lines.reduce((s, l) => s + l.qty, 0);

  const step = (id: string, d: number) => setQty((q) => ({ ...q, [id]: Math.min(99, Math.max(0, (q[id] ?? 0) + d)) }));

  async function copy() {
    try {
      await navigator.clipboard.writeText(orderText(supplier?.name ?? "", todayIso(new Date(), timezone), lines));
      toast("Pedido copiado");
    } catch {
      toast.error("No se pudo copiar.");
    }
  }

  // react-pdf se carga solo aqui para no entrar al bundle inicial.
  async function openPdf(sup: Pick<Supplier, "name" | "email" | "phone">, iso: string, docLines: DocLine[]) {
    try {
      const { orderPdfFile } = await import("./order-pdf");
      const file = await orderPdfFile({ restaurant: restaurantName, brand, supplier: sup, iso, lines: docLines });
      setReady({ file, iso, email: sup.email });
      return true;
    } catch {
      return false;
    }
  }

  async function reopen(o: SavedOrder) {
    const sup = allSuppliers.find((s) => s.id === o.supplier_id) ?? { name: "Proveedor", email: null, phone: null };
    if (!(await openPdf(sup, o.ordered_on, savedOrderLines(o, wines)))) toast.error("No se pudo crear el PDF.");
  }

  async function save() {
    if (!lines.length || busy) return;
    setBusy(true);
    const iso = todayIso(new Date(), timezone);
    const db = createClient();
    const { data: order, error } = await db
      .from("wine_orders")
      .insert({ restaurant_id: restaurantId, supplier_id: supplierId, ordered_on: iso })
      .select("id")
      .single();
    const { error: e2 } = order
      ? await db.from("wine_order_lines").insert(
          lines.map((l) => ({ restaurant_id: restaurantId, wine_order_id: order.id, wine_id: l.id, qty: l.qty, unit_cost: l.cost })),
        )
      : { error };
    if (error || e2) {
      if (order) await db.from("wine_orders").delete().eq("id", order.id); // sin renglones no queda encabezado huerfano
      setBusy(false);
      toast.error("No se pudo guardar el pedido. Intenta de nuevo.");
      return;
    }
    toast("Pedido guardado");
    setQty({});
    setTab("pedidos"); // ahí queda el pedido recién guardado
    router.refresh();
    const docLines = lines.map((l) => ({ name: l.name, winery: l.winery, color: l.color, qty: l.qty, cost: l.cost, detail: wineDetail(l) }));
    if (!(await openPdf(supplier ?? { name: "", email: null, phone: null }, iso, docLines))) {
      toast.error("El pedido se guardó, pero no se pudo crear el PDF.");
    }
    setBusy(false);
  }

  const build = canEdit && suppliers.length > 0;
  const history = (
    <OrderHistory
      orders={orders}
      supplierNames={Object.fromEntries(allSuppliers.map((s) => [s.id, s.name]))}
      wineNames={Object.fromEntries(wines.map((w) => [w.id, w.name]))}
      canEdit={canEdit}
      onPdf={reopen}
    />
  );
  const pdfDialog = ready && (
    <PdfReady file={ready.file} restaurant={restaurantName} supplierEmail={ready.email} iso={ready.iso} onClose={() => setReady(null)} />
  );

  if (!build) {
    return (
      <div className="space-y-4">
        {canEdit && <p className="surface p-6 text-sm text-muted-foreground">Ningún proveedor tiene vinos con costo.</p>}
        {history}
        {pdfDialog}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {pdfDialog}
      <div className="grid gap-1 text-sm font-medium">
        <span id="vino-proveedor">Proveedor</span>
        <Select
          items={suppliers.map((s) => ({ value: s.id, label: s.name }))}
          value={supplierId}
          onValueChange={(v) => {
            setSupplierId(String(v));
            setQty({});
          }}
        >
          {/* data-[size=default]: la variante trae h-8 y le gana a h-11 */}
          <SelectTrigger className="w-full bg-white text-base font-normal data-[size=default]:h-11" aria-labelledby="vino-proveedor">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {suppliers.map((s) => <SelectItem key={s.id} value={s.id} className="min-h-11 text-base">{s.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-3">
        <TabsList className="h-auto">
          {/* "Historial" en vez de "Pedidos": junto a "Pedido" se confundían (pedido de Alex). */}
          <TabsTrigger value="vinos" className="min-h-11 px-3">
            <Grape strokeWidth={1.75} aria-hidden />
            Vinos
          </TabsTrigger>
          <TabsTrigger value="pedido" className="min-h-11 px-3">
            <ClipboardList strokeWidth={1.75} aria-hidden />
            Pedido{bottles > 0 && <span className="tabular-nums"> · {bottles}</span>}
          </TabsTrigger>
          <TabsTrigger value="pedidos" className="min-h-11 px-3">
            <History strokeWidth={1.75} aria-hidden />
            Historial
          </TabsTrigger>
        </TabsList>

        <TabsContent value="vinos" className="space-y-3">
          {colors.length > 1 && (
            <ToggleGroup value={[shownColor]} onValueChange={(v) => v[0] && setColor(v[0])} variant="outline" aria-label="Color" className="w-full flex-wrap sm:w-auto">
              {colors.map((c) => (
                <ToggleGroupItem key={c.key} value={c.key} className="min-h-11 px-3">
                  {c.label} <span className="tabular-nums text-muted-foreground">{options.filter((w) => w.color === c.key).length}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
          {colors.filter((c) => c.key === shownColor).map(({ key, label }) => {
            const rows = options.filter((w) => w.color === key);
            return (
              <div key={key} className="surface overflow-hidden">
                <h3 className="border-b border-border px-4 py-2 font-display text-lg">{label}</h3>
                <ul>
                  {rows.map((w) => (
                    <li key={w.id} className="flex min-h-[60px] items-center gap-3 border-b border-border px-4 py-2 last:border-b-0">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-medium">{w.name}</span>
                          {noBottles(w) && (
                            <Badge className="shrink-0 bg-down/15 text-[color-mix(in_oklab,var(--down)_75%,black)]">Sin botellas</Badge>
                          )}
                        </div>
                        <div className="flex gap-1 text-xs text-muted-foreground">
                          <span className="truncate">{w.winery ?? "—"} · {money(w.cost)}</span>
                          <span className="shrink-0">· hay {num(w.stock)}</span>
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-11"
                        aria-label={`Quitar una botella de ${w.name}`}
                        onClick={() => step(w.id, -1)}
                        disabled={!qty[w.id]}
                      >
                        <Minus strokeWidth={1.75} aria-hidden />
                      </Button>
                      <span className="w-8 text-center text-lg tabular-nums" aria-live="polite">
                        {qty[w.id] ?? 0}
                      </span>
                      <Button
                        variant="outline"
                        size="icon"
                        className="size-11"
                        aria-label={`Agregar una botella de ${w.name}`}
                        onClick={() => step(w.id, 1)}
                      >
                        <Plus strokeWidth={1.75} aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          {colors.length === 0 && <p className="surface p-6 text-sm text-muted-foreground">Este proveedor no tiene vinos con tipo y costo.</p>}
        </TabsContent>

        <TabsContent value="pedido" className="space-y-3">
          <div className="surface overflow-hidden">
            <h3 className="border-b border-border px-4 py-2 font-display text-lg">Pedido</h3>
            {lines.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-4">Vino</TableHead>
                    <TableHead>Bodega</TableHead>
                    <TableHead className="text-right">P. Unit.</TableHead>
                    <TableHead className="text-right">Cant.</TableHead>
                    <TableHead className="pr-4 text-right">Subtotal</TableHead>
                  </TableRow>
                </TableHeader>
                {COLORS.map(({ key, label }) => {
                  const rows = lines.filter((l) => l.color === key);
                  if (!rows.length) return null;
                  return (
                    <TableBody key={key}>
                      {rows.map((l) => (
                        <TableRow key={l.id}>
                          <TableCell className="py-2 pl-4 whitespace-normal">{l.name}</TableCell>
                          <TableCell className="whitespace-normal text-muted-foreground">{l.winery ?? "—"}</TableCell>
                          <TableCell className="text-right tabular-nums">{money(l.cost)}</TableCell>
                          <TableCell className="text-right tabular-nums">{l.qty}</TableCell>
                          <TableCell className="pr-4 text-right tabular-nums">{money(l.qty * l.cost)}</TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="bg-muted/40 font-medium">
                        <TableCell colSpan={4} className="pl-4">
                          Subtotal {label.toLowerCase()}
                        </TableCell>
                        <TableCell className="pr-4 text-right tabular-nums">{money(rows.reduce((s, l) => s + l.qty * l.cost, 0))}</TableCell>
                      </TableRow>
                    </TableBody>
                  );
                })}
              </Table>
            ) : (
              <p className="p-6 text-sm text-muted-foreground">Elige cantidades en la pestaña Vinos para armar el pedido.</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" onClick={save} disabled={!lines.length || busy} aria-busy={busy}>
              <Save strokeWidth={1.75} aria-hidden />
              Guardar pedido
            </Button>
            <Button variant="outline" className="min-h-11" onClick={copy} disabled={!lines.length}>
              <ClipboardCopy strokeWidth={1.75} aria-hidden />
              Copiar
            </Button>
          </div>
        </TabsContent>

        <TabsContent value="pedidos">{history}</TabsContent>
      </Tabs>
    </div>
  );
}
