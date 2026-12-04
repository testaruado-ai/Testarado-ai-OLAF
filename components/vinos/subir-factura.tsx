"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { reducirFoto } from "@/components/tareas/foto";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MAX_ARCHIVO } from "@/app/api/vinos/leer-factura/reglas";
import { createClient } from "@/lib/supabase/client";
import { agrupar, emparejar, listo, repartir, resumen, type Renglon } from "./factura";
import type { SavedOrder } from "./order-doc";
import type { Wine } from "./types";

const TIPOS = ["tinto", "blanco", "rosado", "naranja"] as const;
const NINGUNO = "-";
const num = (v: string) => (v.trim() === "" || Number.isNaN(Number(v)) ? null : Number(v));
// Una sola maqueta: tarjeta apilada en móvil, fila de tabla desde md.
const COL = "md:grid md:grid-cols-[3rem_1.4fr_1fr_7rem_1fr_5rem_6rem_9rem] md:items-center";

/** Lee una factura de vinos con IA, deja revisarla y suma el stock. Solo dueño y jefes. */
export function SubirFactura({
  restaurantId,
  slug,
  vinos,
  proveedores,
  pedidos = [],
  onListo,
}: {
  restaurantId: string;
  slug: string;
  vinos: Wine[];
  proveedores: { id: string; name: string }[];
  /** Pedidos de vino recientes: sus renglones en camino se dan por recibidos con la factura en vez de sumar dos veces. */
  pedidos?: SavedOrder[];
  onListo?: () => void; // la página es del servidor y no puede pasar funciones: por omisión refresca
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [filas, setFilas] = useState<Renglon[] | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [proveedor, setProveedor] = useState("");

  async function leer(file: File) {
    setLeyendo(true);
    try {
      const imagen = file.type.startsWith("image/");
      const archivo: Blob = imagen ? await reducirFoto(file, 2000) : file;
      if (archivo.size > MAX_ARCHIVO) return void toast.error("Sube una imagen o PDF de 4 MB o menos.");
      const body = new FormData();
      body.set("slug", slug);
      body.set("archivo", archivo, imagen ? "factura.jpg" : file.name);
      const res = await fetch("/api/vinos/leer-factura", { method: "POST", body });
      if (res.redirected) return void toast.error("Tu sesión se cerró. Vuelve a entrar.");
      const json = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(json?.lineas)) return void toast.error(json?.error ?? "No se pudo leer el archivo. Intenta de nuevo.");
      if (!json.lineas.length) return void toast("No encontré vinos en esa factura.");
      // Proveedor más común entre los vinos; si ninguno tiene, el primero.
      const cuenta = new Map<string, number>();
      for (const v of vinos) if (v.supplier_id) cuenta.set(v.supplier_id, (cuenta.get(v.supplier_id) ?? 0) + 1);
      const comun = [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0];
      setProveedor(comun ?? proveedores[0]?.id ?? "");
      total.current = { n: 0, m: 0, r: 0 };
      recibidos.current = new Set();
      cubierto.current = new Map();
      setFilas(emparejar(json.lineas, vinos));
    } catch {
      toast.error("No se pudo leer el archivo. Intenta de nuevo.");
    } finally {
      setLeyendo(false);
    }
  }

  // Si cambia nombre o bodega se vuelve a emparejar, para que la etiqueta Nuevo / Ya existe siga al texto.
  const cambia = (i: number, c: Partial<Renglon>) =>
    setFilas((f) =>
      f &&
      f.map((r, j) => {
        if (j !== i) return r;
        const n = { ...r, ...c };
        return "nombre" in c || "bodega" in c ? { ...n, existente: emparejar([n], vinos)[0].existente } : n;
      }),
    );
  const lock = useRef(false);
  const total = useRef({ n: 0, m: 0, r: 0 });
  // Renglones del pedido que esta factura ya dio por recibidos y botellas que cubrieron por vino: un reintento no suma dos veces.
  const recibidos = useRef(new Set<string>());
  const cubierto = useRef(new Map<string, number>());
  const aGuardar = agrupar(filas ?? []);
  const incompleto = (r: Renglon) => r.incluir && !r.hecho && !listo(r);
  const hayIncompletos = (filas ?? []).some(incompleto);
  const marca = (idx: number[]) => setFilas((f) => f && f.map((r, j) => (idx.includes(j) ? { ...r, hecho: true } : r)));

  async function guardar() {
    if (lock.current || !aGuardar.length || hayIncompletos) return; // candado
    lock.current = true;
    setGuardando(true);
    try {
      const db = createClient();
      const nuevos = aGuardar.filter((g) => !g.r.existente);
      const viejos = aGuardar.filter((g) => g.r.existente);
      if (nuevos.length) {
        const { error } = await db.from("wines").insert(
          nuevos.map(({ r }) => ({
            restaurant_id: restaurantId,
            name: r.nombre.trim(),
            winery: r.bodega?.trim() || null,
            color: r.tipo,
            grape: r.uva?.trim() || null,
            cost: r.costo! > 0 ? r.costo : null, // en $0 queda "Sin costo": con costo 0 la carta saldría en $0
            supplier_id: proveedor || null,
            stock: r.cantidad!,
            is_new: true,
            on_list: true,
          })),
        );
        if (error) throw error;
        marca(nuevos.flatMap((g) => g.idx)); // si un update falla después, reintentar no duplica
        total.current.n += nuevos.length;
      }
      for (const { r, idx } of viejos) {
        const e = r.existente!;
        // shortcut: solo ve los pedidos que carga la página (los 10 más recientes); uno más viejo sin recibir no se empareja.
        const abiertos = [...pedidos]
          .sort((a, b) => a.ordered_on.localeCompare(b.ordered_on))
          .flatMap((o) => o.lines)
          .filter((l) => l.wine_id === e.id && l.received_at === null && !recibidos.current.has(l.id));
        const pendiente = Math.max(0, r.cantidad! - (cubierto.current.get(e.id) ?? 0));
        const { recibir } = repartir(pendiente, abiertos);
        let cubre = 0;
        if (recibir.length) {
          // El trigger de wine_order_lines suma esas botellas a wines.stock. Solo cuentan los renglones que sí se marcaron.
          const { data: hechos, error: e1 } = await db
            .from("wine_order_lines")
            .update({ received_at: new Date().toISOString() })
            .in("id", recibir)
            .is("received_at", null)
            .select("id, qty");
          if (e1) throw e1;
          for (const h of hechos ?? []) {
            recibidos.current.add(h.id);
            cubre += Number(h.qty);
          }
          cubierto.current.set(e.id, (cubierto.current.get(e.id) ?? 0) + cubre);
          total.current.r += hechos?.length ?? 0;
        }
        // Siempre el stock de la base: el de la pantalla puede venir de hace rato (otro celular movió botellas) y,
        // si se usaba ese, el guardado se quedaba a medias y volver a subir la factura duplicaba lo ya guardado.
        const { data: w, error: e2 } = await db.from("wines").select("stock").eq("id", e.id).single();
        if (e2) throw e2;
        const base = Number(w.stock);
        const { data, error } = await db
          .from("wines")
          .update({
            stock: base + pendiente - cubre,
            ...(r.costo! > 0 ? { cost: r.costo } : {}), // un renglón en $0 no borra el costo que ya tenía
            ...(e.winery == null && r.bodega ? { winery: r.bodega.trim() } : {}),
            ...(e.color == null && r.tipo ? { color: r.tipo } : {}),
            ...(e.grape == null && r.uva ? { grape: r.uva.trim() } : {}),
          })
          .eq("id", e.id)
          .eq("stock", base) // como wine-table: si alguien movió el stock, no pisarlo
          .select("id");
        if (error) throw error;
        if (!data?.length) {
          toast.error("El inventario cambió. Recarga.");
          router.refresh();
          return;
        }
        marca(idx);
        total.current.m += 1;
      }
      toast(resumen(total.current.n, total.current.m, total.current.r));
      setFilas(null);
      (onListo ?? router.refresh)();
    } catch {
      toast.error("No se pudo guardar. Intenta de nuevo.");
    } finally {
      lock.current = false;
      setGuardando(false);
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) await leer(file);
        }}
      />
      <Button type="button" variant="outline" className="min-h-11" disabled={leyendo} onClick={() => input.current?.click()}>
        {leyendo ? <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden /> : <FileUp strokeWidth={1.75} aria-hidden />}
        {leyendo ? "Leyendo…" : "Subir factura"}
      </Button>
      <Dialog open={!!filas} onOpenChange={(o) => !o && !guardando && setFilas(null)}>
        <DialogContent className="glass max-h-[90dvh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Subir factura</DialogTitle>
            <DialogDescription>Lo leyó la IA: revisa antes de guardar.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <span id="fact-prov" className="text-sm font-medium">Proveedor</span>
            <Select value={proveedor} onValueChange={(v) => setProveedor(String(v))} disabled={guardando}>
              <SelectTrigger className="min-h-11 w-full sm:max-w-xs" aria-labelledby="fact-prov">
                <SelectValue>{proveedores.find((p) => p.id === proveedor)?.name ?? "—"}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {proveedores.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <fieldset disabled={guardando} className="m-0 grid min-w-0 gap-3 border-0 p-0">
            <div className={`hidden gap-2 px-3 text-xs text-muted-foreground ${COL}`} aria-hidden>
              <span>Incluir</span><span>Nombre</span><span>Bodega</span><span>Tipo</span><span>Uva</span><span>Cant.</span><span>Costo</span><span />
            </div>
            {(filas ?? []).map((r, i) => (
              <fieldset key={i} disabled={r.hecho} className={`surface grid grid-cols-2 ${incompleto(r) ? "ring-2 ring-destructive" : ""} gap-2 p-3 ${COL}`}>
                <label className="col-span-2 flex min-h-11 items-center gap-2 text-sm md:col-span-1">
                  <input type="checkbox" aria-label={`Incluir renglón ${i + 1}`} className="size-5 shrink-0" checked={r.incluir} onChange={(e) => cambia(i, { incluir: e.target.checked })} />
                  <span className="md:sr-only">Incluir renglón {i + 1}</span>
                </label>
                <Input className="col-span-2 min-h-11 md:col-span-1" aria-label={`Nombre, renglón ${i + 1}`} value={r.nombre} onChange={(e) => cambia(i, { nombre: e.target.value })} />
                <Input className="col-span-2 min-h-11 md:col-span-1" aria-label={`Bodega, renglón ${i + 1}`} value={r.bodega ?? ""} onChange={(e) => cambia(i, { bodega: e.target.value || null })} />
                <Select value={r.tipo ?? NINGUNO} onValueChange={(v) => cambia(i, { tipo: v === NINGUNO ? null : (v as Renglon["tipo"]) })}>
                  <SelectTrigger className="col-span-2 min-h-11 w-full md:col-span-1" aria-label={`Tipo, renglón ${i + 1}`}>
                    <SelectValue>{r.tipo ?? "—"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NINGUNO}>—</SelectItem>
                    {TIPOS.map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input className="col-span-2 min-h-11 md:col-span-1" aria-label={`Uva, renglón ${i + 1}`} value={r.uva ?? ""} onChange={(e) => cambia(i, { uva: e.target.value || null })} />
                <Input className="min-h-11" aria-label={`Cantidad, renglón ${i + 1}`} inputMode="numeric" defaultValue={r.cantidad ?? ""} onChange={(e) => cambia(i, { cantidad: num(e.target.value) })} />
                <Input className="min-h-11" aria-label={`Costo, renglón ${i + 1}`} inputMode="decimal" defaultValue={r.costo ?? ""} onChange={(e) => cambia(i, { costo: num(e.target.value) })} />
                <span className="col-span-2 text-xs text-muted-foreground md:col-span-1">{r.hecho ? "Guardado" : incompleto(r) ? "Falta cantidad o costo" : r.existente ? `Ya existe: ${r.existente.name}${r.existente.winery ? ` (${r.existente.winery})` : ""}` : "Nuevo"}</span>
              </fieldset>
            ))}
          </fieldset>
          <Button className="min-h-11" disabled={!aGuardar.length || hayIncompletos || guardando} onClick={guardar}>
            {guardando && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
            Guardar
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
