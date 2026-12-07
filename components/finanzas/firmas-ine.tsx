"use client";

import { useState } from "react";
import { ChevronDown, LoaderCircle, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Resultado } from "@/lib/ia/firma-reglas";
import { createClient } from "@/lib/supabase/client";
import { firmadasTexto } from "./cierre";
import type { TipoRecibo } from "./recibo";

/** Un recibo firmado de la semana (id lleva el tipo). resultado null = aún sin revisar (la ruta revisa 12 por llamada). */
export type FilaFirma = { id: string; tipo: TipoRecibo; nombre: string; resultado: Resultado | null; nota: string | null; firma: string; ine: string | null };

/** La nota ya es el texto corto ("Coincide", "No coincide (3 intentos)", "Falta su INE"…); las que no coinciden piden revisarla. */
export const textoFirma = ({ resultado, nota }: Pick<FilaFirma, "resultado" | "nota">) =>
  !resultado ? "Sin revisar todavía" : resultado === "no_se_parece" ? `${nota || "No coincide"}: revísala` : nota || (resultado === "se_parece" ? "Coincide" : "No se pudo revisar");
const ERROR = "No se pudieron revisar las firmas. Intenta de nuevo.";

/** Cada persona con su resultado en texto (no solo color). */
export function ListaFirmas({ filas, onVer }: { filas: FilaFirma[]; onVer: (f: FilaFirma) => void }) {
  return (
    <ul className="grid gap-2">
      {filas.map((f) => {
        const mala = f.resultado === "no_se_parece";
        return (
          <li key={f.id} className={`grid gap-1 rounded-xl border p-3 ${mala ? "border-down bg-down/10" : "border-border"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium [overflow-wrap:anywhere]">{f.nombre} · {f.tipo === "propina" ? "Propina" : "Nómina"}</span>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => onVer(f)} aria-label={`Ver la firma y la INE de ${f.nombre}, ${f.tipo === "propina" ? "propina" : "nómina"}`}>
                Ver firma e INE
              </Button>
            </div>
            <p className={`flex items-start gap-1.5 text-sm ${mala ? "font-semibold text-down" : f.resultado === "se_parece" ? "" : "text-muted-foreground"}`}>
              {mala && <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />}
              {textoFirma(f)}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/** Tarjeta de Finanzas: la firma dibujada de cada recibo contra la de su INE, revisada al firmar. Guía para el dueño. */
export function FirmasIne({ slug, week, nominas, propinas }: { slug: string; week: string; nominas: number; propinas: number }) {
  const [abierta, setAbierta] = useState(false);
  const [filas, setFilas] = useState<FilaFirma[] | null>(null);
  const [faltan, setFaltan] = useState(0);
  const [cargando, setCargando] = useState(false);
  const [ver, setVer] = useState<{ fila: FilaFirma; firma: string; ine: string | null } | null>(null);
  if (nominas + propinas === 0) return null;

  // Casi todas se revisaron al firmar; la ruta solo llama a la IA con las que no tienen revisión (recibos de antes) o les falló hace más de 12 h.
  async function revisar() {
    setCargando(true);
    try {
      // Una llamada por tipo de recibo: cada una revisa hasta 12 y guarda por (pago, tipo).
      const tipos = (["nomina", "propina"] as const).filter((t) => (t === "nomina" ? nominas : propinas) > 0);
      const js = await Promise.all(
        tipos.map(async (tipo) => {
          const res = await fetch("/api/firmas/revisar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, week, tipo }) });
          return { ok: res.ok, j: await res.json() };
        }),
      );
      const mala = js.find((x) => !x.ok);
      if (mala) return void toast.error(mala.j.error ?? ERROR);
      setFilas(js.flatMap((x) => x.j.filas as FilaFirma[]).sort((a, b) => a.nombre.localeCompare(b.nombre, "es") || a.tipo.localeCompare(b.tipo)));
      setFaltan(js.reduce((a, x) => a + (x.j.faltan as number), 0));
    } catch {
      toast.error(ERROR);
    } finally {
      setCargando(false);
    }
  }

  function alternar() {
    setAbierta(!abierta);
    if (!abierta && !filas && !cargando) void revisar();
  }

  // Ligas firmadas de 5 min, al abrir: el dueño puede leer los dos buckets privados.
  async function abrirVer(fila: FilaFirma) {
    try {
      const sb = createClient();
      const [f, i] = await Promise.all([
        sb.storage.from("firmas").createSignedUrl(fila.firma, 300),
        fila.ine ? sb.storage.from("ine").createSignedUrl(fila.ine, 300) : null,
      ]);
      if (!f.data) throw f.error;
      setVer({ fila, firma: f.data.signedUrl, ine: i?.data?.signedUrl ?? null });
    } catch {
      toast.error("No se pudo abrir la firma. Intenta de nuevo.");
    }
  }

  const malas = filas?.filter((f) => f.resultado === "no_se_parece").length ?? 0;
  const titulo = `Firmas contra INE · ${firmadasTexto(nominas, propinas)}${malas > 0 ? ` · ${malas} no ${malas === 1 ? "coincide" : "coinciden"}` : ""}`;

  return (
    <section className="surface">
      <h2>
        <button
          type="button"
          aria-expanded={abierta}
          aria-controls="sec-firmas"
          onClick={alternar}
          className={`tocable flex min-h-[60px] w-full items-center gap-3 bg-card px-4 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${abierta ? "rounded-t-2xl border-b border-border" : "rounded-2xl"}`}
        >
          <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{titulo}</span>
          <ChevronDown strokeWidth={1.75} className={`size-5 shrink-0 text-brand transition-transform ${abierta ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </h2>
      {abierta && (
        <div id="sec-firmas" className="grid gap-3 p-3">
          <p className="text-sm text-muted-foreground">
            La IA compara la firma con la de su INE al firmar. Si no coincide tres veces, sin INE o si la IA falla, el recibo se firma igual y queda aquí. Es una guía, no un peritaje.
          </p>
          {cargando && (
            <p role="status" className="flex items-center gap-2 text-sm">
              <LoaderCircle className="size-4 animate-spin" strokeWidth={1.75} aria-hidden />
              Revisando firmas…
            </p>
          )}
          {filas && <ListaFirmas filas={filas} onVer={abrirVer} />}
          {!cargando && (faltan > 0 || !filas) && (
            <Button type="button" className="min-h-11" onClick={revisar}>
              {filas ? `Revisar las que faltan (${faltan})` : "Intentar de nuevo"}
            </Button>
          )}
        </div>
      )}

      <Dialog open={!!ver} onOpenChange={(o) => !o && setVer(null)}>
        <DialogContent className="glass max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{ver && `${ver.fila.nombre} · ${ver.fila.tipo === "propina" ? "Propina" : "Nómina"}`}</DialogTitle>
            <DialogDescription>{ver && textoFirma(ver.fila)}</DialogDescription>
          </DialogHeader>
          {ver && (
            <div className="grid gap-3 sm:grid-cols-2">
              <figure className="grid content-start gap-1">
                <figcaption className="text-sm font-medium">Firma del recibo</figcaption>
                {/* eslint-disable-next-line @next/next/no-img-element -- liga firmada temporal del bucket privado */}
                <img src={ver.firma} alt={`Firma del recibo de ${ver.fila.nombre}`} className="w-full rounded-lg border border-border bg-white object-contain" />
              </figure>
              <figure className="grid content-start gap-1">
                <figcaption className="text-sm font-medium">INE (frente)</figcaption>
                {ver.ine ? (
                  // eslint-disable-next-line @next/next/no-img-element -- liga firmada temporal del bucket privado
                  <img src={ver.ine} alt={`INE de ${ver.fila.nombre}, frente`} className="w-full rounded-lg border border-border object-contain" />
                ) : (
                  <p className="text-sm text-muted-foreground">{ver.fila.ine ? "No se pudo abrir la INE." : "Falta su INE. Súbela en Ajustes."}</p>
                )}
              </figure>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
