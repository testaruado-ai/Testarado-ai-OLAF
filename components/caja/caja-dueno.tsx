"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { WeekPicker } from "@/components/finanzas/week-picker";
import { money } from "@/lib/format";
import { descuadre, descuadreTexto, propinaDoble, resumenGastos, type Corte, type Gasto } from "@/lib/caja";
import { weekDays } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/client";
import type { Brand } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { DescargarGastos } from "./descargar-gastos";
import { borrarFotoCaja, diaCorto } from "./foto-caja";
import { GastoDialog } from "./gasto-dialog";

const ESTADO = { pendiente: "Pendiente", aprobado: "Aprobado", rechazado: "Rechazado" } as const;
const hora = (iso: string, tz: string) => new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", timeZone: tz }).format(new Date(iso));

/** "Ver foto": pide la liga firmada (60 s) al abrir y la muestra en un diálogo. */
function VerFoto({ path, label, texto = "Ver foto" }: { path: string; label: string; texto?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  async function abrir() {
    if (cargando) return;
    setCargando(true);
    try {
      const { data, error } = await createClient().storage.from("caja").createSignedUrl(path, 60);
      if (error || !data) throw error ?? new Error("sin liga");
      setUrl(data.signedUrl);
    } catch {
      toast.error("No se pudo abrir la foto. Intenta de nuevo.");
    } finally {
      setCargando(false);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" className="min-h-11" onClick={abrir} disabled={cargando} aria-label={`Ver foto: ${label}`}>
        {cargando ? "Abriendo…" : texto}
      </Button>
      <Dialog open={!!url} onOpenChange={(o) => !o && setUrl(null)}>
        <DialogContent className="glass max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Foto</DialogTitle>
            <DialogDescription>{label}</DialogDescription>
          </DialogHeader>
          {/* eslint-disable-next-line @next/next/no-img-element -- liga firmada temporal del bucket privado */}
          {url && <img src={url} alt={`Foto: ${label}`} className="max-h-[70dvh] w-full rounded-lg object-contain" />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function CorteDia({
  day,
  corte,
  quien,
  timezone,
  ocupado,
  onAprobar,
  onRechazar,
}: {
  day: string;
  corte?: Corte;
  quien: string;
  timezone: string;
  ocupado: boolean;
  onAprobar: (c: Corte) => void;
  onRechazar: (c: Corte) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const montos: [string, number][] = corte
    ? [
        ["Efectivo", corte.cash], ["Propina en efectivo", corte.cash_tips], ["Débito", corte.debit], ["Propina débito", corte.debit_tips ?? 0], ["Crédito", corte.credit], ["Propina crédito", corte.credit_tips ?? 0],
        ...(corte.terminal_total == null ? [] : [["Total de la terminal", corte.terminal_total] as [string, number]]),
        ...(corte.bebidas == null ? [] : [["Venta de bebidas", corte.bebidas] as [string, number]]),
      ]
    : [];
  // Lo que la terminal cobró de más o de menos contra las tarjetas del corte (ventas y propinas).
  const dif = corte ? descuadre(corte) : null;
  return (
    <li className="surface p-4">
      <button
        type="button"
        className={cn("flex min-h-11 w-full items-center justify-between gap-3 text-left", corte && "tocable rounded-xl px-3")}
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={corte ? abierto : undefined}
        disabled={!corte}
      >
        <span className="font-medium">{diaCorto(day)}</span>
        <span className={cn("flex items-center gap-1 text-sm", corte?.estado === "pendiente" ? "font-medium text-foreground" : "text-muted-foreground")}>
          {corte ? ESTADO[corte.estado] : "Sin corte"}
          {!!dif && <span className="text-destructive">· No cuadra</span>}
          {corte && <ChevronDown className={cn("size-4 text-brand transition-transform", abierto && "rotate-180")} strokeWidth={1.75} aria-hidden />}
        </span>
      </button>
      {corte && abierto && (
        <div className="mt-3 space-y-3 border-t pt-3">
          <p className="text-sm text-muted-foreground">
            Lo subió {quien} a las {hora(corte.subido_at, timezone).replace(/\.$/, "")}.
          </p>
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
            {montos.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="text-right font-medium tabular-nums">{money(v)}</dd>
              </div>
            ))}
          </dl>
          {!!dif && (
            <p role="status" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              {descuadreTexto(dif)}.
              {/* Sin esto parecía que faltaba dinero, cuando solo estaba mal capturado (corte del 4 dic). */}
              {propinaDoble(corte) && " Parece que Débito y Crédito se capturaron con la propina incluida: el dinero sí cuadra. Rechaza el corte para que lo reenvíen sin propina."}
            </p>
          )}
          {corte.nota && <p className="text-sm [overflow-wrap:anywhere]">Nota: {corte.nota}</p>}
          {corte.estado === "rechazado" && <p className="text-sm text-destructive [overflow-wrap:anywhere]">Motivo: {corte.motivo}</p>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <VerFoto path={corte.foto} label={`corte del ${diaCorto(day)}`} texto={corte.fotos?.length ? "Ver Corte X" : "Ver foto"} />
            {(corte.fotos ?? []).map((f, i) => (
              <VerFoto key={f} path={f} label={`${i === 0 ? "ticket de la terminal" : "otra foto"} del ${diaCorto(day)}`} texto={i === 0 ? "Ver ticket" : "Ver otra"} />
            ))}
            {corte.estado === "pendiente" && (
              <>
                <Button type="button" className="min-h-11" onClick={() => onAprobar(corte)} disabled={ocupado}>Aprobar</Button>
                <Button type="button" variant="destructive" className="min-h-11" onClick={() => onRechazar(corte)} disabled={ocupado}>Rechazar</Button>
              </>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/** Vista del dueño: cortes de la semana por aprobar/rechazar y gastos con subtotales y PDF. */
export function CajaDueno({
  slug,
  restaurantId,
  restaurant,
  hoy,
  timezone,
  semana,
  cortes,
  gastos,
  nombres,
  categorias,
}: {
  slug: string;
  restaurantId: string;
  restaurant: { name: string; brand: Brand };
  hoy: string;
  timezone: string;
  semana: string;
  cortes: Corte[];
  gastos: Gasto[];
  nombres: Record<string, string>;
  categorias: string[];
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const lock = useRef(false);
  const [rechazando, setRechazando] = useState<Corte | null>(null);
  const [motivo, setMotivo] = useState("");
  const [errMotivo, setErrMotivo] = useState("");
  const [anotando, setAnotando] = useState(false);
  const [quitando, setQuitando] = useState<Gasto | null>(null);
  const dias = weekDays(semana);
  const resumen = resumenGastos(gastos);

  /** Una acción a la vez; `fn` regresa null si salió bien o el mensaje de error (cadena vacía = texto genérico). */
  const deRpc = (error: { code?: string; message: string } | null) => (error ? (error.code === "P0001" ? error.message : "") : null);
  async function correr(fn: () => Promise<string | null>, ok: string, fallo: string) {
    if (lock.current) return false;
    lock.current = true;
    setOcupado(true);
    try {
      const msg = await fn();
      if (msg !== null) {
        toast.error(msg || fallo);
        return false;
      }
      toast.success(ok);
      router.refresh();
      return true;
    } catch {
      toast.error(fallo);
      return false;
    } finally {
      lock.current = false;
      setOcupado(false);
    }
  }

  const aprobar = (c: Corte) =>
    correr(async () => deRpc((await createClient().rpc("aprobar_corte", { p_corte: c.id })).error), "Corte aprobado.", "No se pudo aprobar el corte. Intenta de nuevo.");

  async function rechazar(e: React.FormEvent) {
    e.preventDefault();
    const m = motivo.trim();
    if (!m || m.length > 120) return setErrMotivo("Escribe el motivo, de 1 a 120 caracteres.");
    if (!rechazando) return;
    setErrMotivo("");
    const ok = await correr(
      async () => deRpc((await createClient().rpc("rechazar_corte", { p_corte: rechazando.id, p_motivo: m })).error),
      "Corte rechazado.",
      "No se pudo rechazar el corte. Intenta de nuevo.",
    );
    if (ok) {
      setRechazando(null);
      setMotivo("");
    }
  }

  async function quitar() {
    const g = quitando;
    if (!g) return;
    const ok = await correr(
      async () => {
        const { data, error } = await createClient().from("gastos").delete().eq("id", g.id).select("id");
        return error || !data?.length ? "No se pudo quitar el gasto. Intenta de nuevo." : null;
      },
      "Gasto quitado.",
      "No se pudo quitar el gasto. Intenta de nuevo.",
    );
    if (ok) {
      if (g.foto) borrarFotoCaja(g.foto);
      setQuitando(null);
    }
  }

  const renglon = (g: Gasto) => (
    <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-sm font-medium [overflow-wrap:anywhere]">{g.concepto}</p>
        <p className="text-xs text-muted-foreground">
          {diaCorto(g.day)}
          {g.origen === "factura" && ` · Factura de barra${g.creado_por && nombres[g.creado_por] ? `, la subió ${nombres[g.creado_por]}` : ""}`}
        </p>
      </div>
      <span className="text-sm font-medium tabular-nums">{money(g.monto)}</span>
      {g.foto && <VerFoto path={g.foto} label={g.concepto} />}
      <Button type="button" variant="destructive" className="min-h-11" onClick={() => setQuitando(g)} disabled={ocupado} aria-label={`Quitar ${g.concepto}`}>
        Quitar
      </Button>
    </li>
  );

  const grupo = (titulo: string, total: number, lista: Gasto[]) => (
    <section key={titulo} className="surface p-4" aria-label={titulo}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-base font-semibold">{titulo}</h3>
        <span className="font-medium tabular-nums">{money(total)}</span>
      </div>
      <ul className="mt-1 divide-y">{lista.map(renglon)}</ul>
    </section>
  );

  return (
    <div className="space-y-4">
      <WeekPicker slug={slug} week={semana} path="caja" />
      <Tabs defaultValue="cortes">
        <TabsList className="h-auto w-full sm:w-fit">
          <TabsTrigger value="cortes" className="min-h-11 flex-1 px-4 text-sm">Cortes</TabsTrigger>
          <TabsTrigger value="gastos" className="min-h-11 flex-1 px-4 text-sm">Gastos</TabsTrigger>
        </TabsList>
        <TabsContent value="cortes">
          <ul className="space-y-3">
            {dias.map((d) => {
              const c = cortes.find((x) => x.day === d);
              return (
                <CorteDia
                  key={d}
                  day={d}
                  corte={c}
                  quien={(c?.subido_por && nombres[c.subido_por]) || "alguien del equipo"}
                  timezone={timezone}
                  ocupado={ocupado}
                  onAprobar={aprobar}
                  onRechazar={(x) => {
                    setMotivo("");
                    setErrMotivo("");
                    setRechazando(x);
                  }}
                />
              );
            })}
          </ul>
        </TabsContent>
        <TabsContent value="gastos" className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" className="min-h-11" onClick={() => setAnotando(true)}>
              <Plus strokeWidth={1.75} aria-hidden />
              Anotar gasto
            </Button>
            <DescargarGastos semana={semana} restaurant={restaurant} gastos={gastos} />
          </div>
          {gastos.length === 0 ? (
            <p className="surface p-4 text-sm text-muted-foreground">Todavía no hay gastos esta semana.</p>
          ) : (
            <>
              {resumen.categorias.map((c) => grupo(c.categoria, c.total, c.gastos))}
              {resumen.vales.gastos.length > 0 && grupo("Vales de tarjeta", resumen.vales.total, resumen.vales.gastos)}
              <p className="flex items-baseline justify-between px-4 text-base font-semibold">
                <span>Total de la semana</span>
                <span className="tabular-nums">{money(resumen.total)}</span>
              </p>
            </>
          )}
        </TabsContent>
      </Tabs>

      <GastoDialog open={anotando} onOpenChange={setAnotando} restaurantId={restaurantId} hoy={hoy} categorias={categorias} onGuardado={() => router.refresh()} />

      <Dialog open={!!rechazando} onOpenChange={(o) => !o && !ocupado && setRechazando(null)}>
        <DialogContent className="glass max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Rechazar corte</DialogTitle>
            <DialogDescription>{rechazando ? `Corte del ${diaCorto(rechazando.day)}. ` : ""}El motivo le llega a quien lo subió.</DialogDescription>
          </DialogHeader>
          <form onSubmit={rechazar} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label htmlFor="motivo" className="text-sm font-medium">Motivo</label>
              <Input id="motivo" className="min-h-11" maxLength={120} value={motivo} onChange={(e) => setMotivo(e.target.value)} aria-invalid={!!errMotivo} aria-describedby={errMotivo ? "motivo-err" : undefined} disabled={ocupado} />
              {errMotivo && <p id="motivo-err" className="text-sm text-destructive">{errMotivo}</p>}
            </div>
            <Button type="submit" variant="destructive" className="min-h-11 w-full" disabled={ocupado}>Rechazar</Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!quitando} onOpenChange={(o) => !o && !ocupado && setQuitando(null)}>
        <DialogContent className="glass sm:max-w-md">
          <DialogHeader>
            <DialogTitle>¿Quitar este gasto?</DialogTitle>
            <DialogDescription>
              {quitando ? `${quitando.concepto}, ${money(quitando.monto)}, ${diaCorto(quitando.day)}. ` : ""}No se puede deshacer.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button type="button" variant="destructive" className="min-h-11" onClick={quitar} disabled={ocupado}>Quitar</Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setQuitando(null)} disabled={ocupado}>Cancelar</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
