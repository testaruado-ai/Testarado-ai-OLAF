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
import { money } from "@/lib/format";
import type { FacturaLeida } from "@/lib/ia/tipos";
import { createClient } from "@/lib/supabase/client";
import { agrupar, cuadre, cuando, emparejar, listo, resumen, type Renglon } from "./factura";
import type { Wine } from "./types";

const TIPOS = ["tinto", "blanco", "rosado", "naranja"] as const;
const NINGUNO = "-";
const NO_GUARDA = "No se pudo guardar. No se movió nada: intenta de nuevo.";
// La respuesta no llegó (sin señal): pudo haber entrado. Al tocar Guardar otra vez la base reconoce la factura y avisa.
const NO_SUPE = "No supe si se guardó. Toca Guardar otra vez: si ya entró, te aviso.";
const num = (v: string) => (v.trim() === "" || Number.isNaN(Number(v)) ? null : Number(v));
// Una sola maqueta: tarjeta apilada en móvil, fila de tabla desde md.
const COL = "md:grid md:grid-cols-[3rem_1.4fr_1fr_7rem_1fr_5rem_6rem_9rem] md:items-center";

/** Lee una factura de vinos con IA, deja revisarla y suma el stock. Solo dueño y jefes. */
export function SubirFactura({
  restaurantId,
  slug,
  vinos,
  proveedores,
  onListo,
}: {
  restaurantId: string;
  slug: string;
  vinos: Wine[];
  proveedores: { id: string; name: string }[];
  onListo?: () => void; // la página es del servidor y no puede pasar funciones: por omisión refresca
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [filas, setFilas] = useState<Renglon[] | null>(null);
  const [total, setTotal] = useState<number | null>(null); // el total que trae la factura, para comparar con la suma
  const [leyendo, setLeyendo] = useState(false);
  const [enderezando, setEnderezando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [proveedor, setProveedor] = useState("");
  const [repetida, setRepetida] = useState<string | null>(null); // cuándo se guardó esta misma factura, si la base la reconoce

  async function leer(file: File) {
    setLeyendo(true);
    try {
      const imagen = file.type.startsWith("image/");
      // Regresa la lectura o, si no se pudo, el texto del error.
      const mandar = async (giro: FacturaLeida["giro"] = 0): Promise<FacturaLeida | string> => {
        const archivo: Blob = imagen ? await reducirFoto(file, 2000, giro) : file;
        if (archivo.size > MAX_ARCHIVO) return "Sube una imagen o PDF de 4 MB o menos.";
        const body = new FormData();
        body.set("slug", slug);
        body.set("archivo", archivo, imagen ? "factura.jpg" : file.name);
        const res = await fetch("/api/vinos/leer-factura", { method: "POST", body });
        if (res.redirected) return "Tu sesión se cerró. Vuelve a entrar.";
        const json = await res.json().catch(() => null);
        if (!res.ok || !Array.isArray(json?.lineas)) return typeof json?.error === "string" ? json.error : "No se pudo leer el archivo. Intenta de nuevo.";
        return json;
      };
      let json = await mandar();
      if (typeof json === "string") return void toast.error(json);
      // La hoja salió de lado o de cabeza (5 dic: así es como los modelos cruzan renglones): se endereza aquí y se lee otra
      // vez. Una sola vuelta; si la segunda falla o sale vacía, queda la primera. Un PDF no se gira.
      if (imagen && json.giro) {
        setEnderezando(true);
        const derecha = await mandar(json.giro).catch(() => "");
        if (typeof derecha !== "string" && derecha.lineas.length) json = derecha;
      }
      if (!json.lineas.length) return void toast("No encontré vinos en esa factura.");
      // Proveedor más común entre los vinos; si ninguno tiene, el primero.
      const cuenta = new Map<string, number>();
      for (const v of vinos) if (v.supplier_id) cuenta.set(v.supplier_id, (cuenta.get(v.supplier_id) ?? 0) + 1);
      const comun = [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0];
      setProveedor(comun ?? proveedores[0]?.id ?? "");
      setRepetida(null);
      setTotal(json.total ?? null);
      setFilas(emparejar(json.lineas, vinos));
    } catch {
      toast.error("No se pudo leer el archivo. Intenta de nuevo.");
    } finally {
      setLeyendo(false);
      setEnderezando(false);
    }
  }

  // Si cambia nombre o bodega se vuelve a emparejar, para que la etiqueta Nuevo / Ya existe siga al texto.
  // Cualquier cambio quita el aviso de factura repetida: ya es otra factura y se vuelve a preguntar a la base.
  const cambia = (i: number, c: Partial<Renglon>) => {
    setRepetida(null);
    setFilas((f) =>
      f &&
      f.map((r, j) => {
        if (j !== i) return r;
        const n = { ...r, ...c };
        return "nombre" in c || "bodega" in c ? { ...n, existente: emparejar([n], vinos)[0].existente } : n;
      }),
    );
  };
  const lock = useRef(false);
  const aGuardar = agrupar(filas ?? []);
  const suma = cuadre(filas ?? [], total);
  const incompleto = (r: Renglon) => r.incluir && !listo(r);
  const hayIncompletos = (filas ?? []).some(incompleto);

  async function guardar(forzar = false) {
    if (lock.current || !aGuardar.length || hayIncompletos) return; // candado
    lock.current = true;
    setGuardando(true);
    try {
      // Una sola operación en la base (0060): la factura entra completa o no entra, y si ya se había guardado, avisa.
      const { data, error } = await createClient().rpc("guardar_factura_vinos", {
        p_restaurant: restaurantId,
        p_proveedor: proveedor || null,
        p_lineas: aGuardar.map(({ r }) => ({
          wine_id: r.existente?.id ?? null,
          nombre: r.nombre.trim(),
          bodega: r.bodega?.trim() || null,
          tipo: r.tipo,
          uva: r.uva?.trim() || null,
          cantidad: r.cantidad,
          costo: r.costo,
        })),
        p_forzar: forzar,
      });
      if (error) {
        setRepetida(null); // el siguiente toque vuelve a preguntar: un "de todos modos" sin respuesta no se repite a ciegas
        return void toast.error(error.code === "P0001" ? error.message : error.code ? NO_GUARDA : NO_SUPE);
      }
      const d = data as { repetida?: string; nuevos?: number; actualizados?: number; recibidos?: number } | null;
      if (d?.repetida) return void setRepetida(d.repetida);
      toast(resumen(d?.nuevos ?? 0, d?.actualizados ?? 0, d?.recibidos ?? 0));
      setFilas(null);
      (onListo ?? router.refresh)();
    } catch {
      setRepetida(null);
      toast.error(NO_SUPE);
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
        {enderezando ? "Enderezando…" : leyendo ? "Leyendo…" : "Subir factura"}
      </Button>
      <Dialog open={!!filas} onOpenChange={(o) => !o && !guardando && setFilas(null)}>
        <DialogContent className="glass max-h-[90dvh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>Subir factura</DialogTitle>
            <DialogDescription>Lo leyó la IA: revisa antes de guardar. El costo es por botella, ya con IEPS e IVA.</DialogDescription>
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
              <fieldset key={i} className={`surface grid grid-cols-2 ${incompleto(r) ? "ring-2 ring-destructive" : ""} gap-2 p-3 ${COL}`}>
                <label className="col-span-2 flex min-h-11 items-center gap-2 text-sm md:col-span-1">
                  <input type="checkbox" aria-label={`Incluir renglón ${i + 1}`} className="size-5 shrink-0" checked={r.incluir} onChange={(e) => cambia(i, { incluir: e.target.checked })} />
                  <span className="md:sr-only">Incluir renglón {i + 1}</span>
                </label>
                <Input className="col-span-2 min-h-11 md:col-span-1" aria-label={`Nombre, renglón ${i + 1}`} maxLength={120} value={r.nombre} onChange={(e) => cambia(i, { nombre: e.target.value })} />
                <Input className="col-span-2 min-h-11 md:col-span-1" aria-label={`Bodega, renglón ${i + 1}`} maxLength={120} value={r.bodega ?? ""} onChange={(e) => cambia(i, { bodega: e.target.value || null })} />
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
                <Input className="col-span-2 min-h-11 md:col-span-1" aria-label={`Uva, renglón ${i + 1}`} maxLength={120} value={r.uva ?? ""} onChange={(e) => cambia(i, { uva: e.target.value || null })} />
                <Input className="min-h-11" aria-label={`Cantidad, renglón ${i + 1}`} inputMode="numeric" defaultValue={r.cantidad ?? ""} onChange={(e) => cambia(i, { cantidad: num(e.target.value) })} />
                <Input className="min-h-11" aria-label={`Costo, renglón ${i + 1}`} inputMode="decimal" defaultValue={r.costo ?? ""} onChange={(e) => cambia(i, { costo: num(e.target.value) })} />
                <span className="col-span-2 text-xs text-muted-foreground md:col-span-1">{incompleto(r) ? "Falta cantidad o costo" : r.existente ? `Ya existe: ${r.existente.name}${r.existente.winery ? ` (${r.existente.winery})` : ""}` : "Nuevo"}</span>
              </fieldset>
            ))}
          </fieldset>
          {suma &&
            (suma.cuadra ? (
              <p role="status" className="text-sm text-muted-foreground">Los renglones suman {money(suma.suma)}: coincide con el total de la factura.</p>
            ) : (
              <p role="status" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                Los renglones suman {money(suma.suma)} y la factura dice {money(total!)}. Revisa cantidades y costos. Si la factura trae flete, descuento u otro cargo, o quitaste renglones, es normal.
              </p>
            ))}
          {repetida ? (
            <div role="alert" className="surface grid gap-3 p-4">
              <p className="text-sm font-medium">Esta factura ya se guardó {cuando(repetida)}.</p>
              <p className="text-sm text-muted-foreground">Si la guardas otra vez, las botellas se suman de nuevo.</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button className="min-h-11" disabled={guardando} onClick={() => setFilas(null)}>No guardar</Button>
                <Button variant="outline" className="min-h-11" disabled={guardando} onClick={() => guardar(true)}>
                  {guardando && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
                  Guardar de todos modos
                </Button>
              </div>
            </div>
          ) : (
            <Button className="min-h-11" disabled={!aGuardar.length || hayIncompletos || guardando} onClick={() => guardar()}>
              {guardando && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
              Guardar
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
