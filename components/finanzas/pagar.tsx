"use client";

import type { Json } from "@/lib/supabase/types";
import { useRef, useState } from "react";
import { FileSignature, FileText, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { weekWhen } from "@/components/horarios/horario";
import { PdfReady } from "@/components/vinos/pdf-ready";
import { money, parseDecimal } from "@/lib/format";
import { round2 } from "@/lib/reglas/dinero";
import { createClient } from "@/lib/supabase/client";
import type { Brand } from "@/lib/tenant";
import { bolsaLine, hasTip, nominaBloqueada, pagoNomina, pagoPropina, payTotals, propinaBloqueada, type Paid, type PayRow } from "./cierre";
import type { Fiscal } from "./recibo";
import type { Points } from "./types";

export type Deduction = { id: string; amount: number; note: string };

const GOLD = "bg-ref/15 text-[color-mix(in_oklab,var(--ref)_60%,black)]";
const AMOUNTS = "grid grid-cols-3 gap-2 sm:w-72 sm:text-right"; // misma rejilla en filas y encabezado
const CAPTION = "block text-[11px] text-muted-foreground sm:hidden";
const COLS = "staff_id, dias, puntos, nomina, propina, sueldo_semanal, pago_fijo, bolsa, puntos_total, signed_at, signed_name, propina_paid_at, signed_firma, propina_signed_at, propina_signed_name, propina_signed_firma, signed_asistencia, signed_turnos, signed_ajuste";
const FAIL = "No se pudo guardar el pago. Intenta de nuevo.";
const SIGNED = "Firmado: ya no se puede quitar";
const SIGNED_MSG = "Ya está firmado, no se puede quitar.";
const TIP_SIGNED = "La propina ya está firmada, no se puede cambiar.";
const num = (x: number | null | undefined) => (x == null ? null : Number(x));
const toPaid = (r: Omit<Paid, "signed_asistencia" | "signed_turnos"> & { signed_asistencia?: Json | null; signed_turnos?: Json | null }): Paid => ({
  staff_id: r.staff_id, dias: Number(r.dias), puntos: Number(r.puntos), nomina: Number(r.nomina), propina: Number(r.propina),
  sueldo_semanal: num(r.sueldo_semanal), pago_fijo: r.pago_fijo ?? null, bolsa: num(r.bolsa), puntos_total: num(r.puntos_total),
  signed_at: r.signed_at ?? null, signed_name: r.signed_name ?? null, propina_paid_at: r.propina_paid_at ?? null, signed_firma: r.signed_firma ?? null,
  propina_signed_at: r.propina_signed_at ?? null, propina_signed_name: r.propina_signed_name ?? null, propina_signed_firma: r.propina_signed_firma ?? null,
  signed_asistencia: (r.signed_asistencia ?? null) as Paid["signed_asistencia"], signed_turnos: (r.signed_turnos ?? null) as Paid["signed_turnos"], signed_ajuste: num(r.signed_ajuste),
});
const stamp = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Mexico_City" });
/** "Nómina firmada 16 nov, 10:42" / "Propina firmada 18 nov, 09:10" */
const firmadoCorto = (quien: "Nómina" | "Propina", iso: string) => {
  const p = Object.fromEntries(stamp.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${quien} firmada ${p.day} ${p.month.replace(".", "")}, ${p.hour}:${p.minute}`;
};

export function Pagar({ restaurantId, restaurantName, brand, fiscal, week, days, rows, points, expected, ajuste, fijo, rest, pointValue, totalPoints, pool, grossPool, deductions, onDeductionAdded, onDeductionRemoved, ingreso, fee, tipPct, salesComplete, missingSaleDays, enCurso, reciboEnCurso, espera, onPaid, equipo }: {
  restaurantId: string;
  restaurantName: string;
  brand: Brand;
  fiscal?: Fiscal;
  week: string;
  days: string[];
  rows: PayRow[];
  /** Asistencia por dia: los recibos dicen que dias vino cada quien. */
  points: Points;
  /** Dias que a cada quien le tocaba venir: el recibo marca faltas y descansos. */
  expected: (id: string, day: string) => boolean;
  /** La semana no ha terminado: los montos son lo ganado hasta hoy. */
  enCurso: boolean;
  /** Para el recibo impreso: el domingo ya trae "Tu semana", igual que el buzón del empleado. */
  reciboEnCurso: boolean;
  /** Texto de espera: se están pidiendo los datos al servidor, o no cargaron. Mientras no esté vacío, las casillas no dejan marcar. */
  espera: string;
  /** Asistencias que el dueño dejó fijas: el recibo no las explica día por día. */
  fijo: Record<string, number>;
  ajuste: Record<string, number>;
  rest: number;
  pointValue: number;
  totalPoints: number;
  /** Bolsa neta (ya sin descuentos): la que se reparte y se guarda al pagar. */
  pool: number;
  grossPool: number;
  deductions: Deduction[];
  onDeductionAdded: (d: Deduction) => void;
  onDeductionRemoved: (id: string) => void;
  /** Venta y propinas de la semana: la base de la bolsa. */
  ingreso: number;
  /** Comisión de la terminal, en fracción. */
  fee: number;
  tipPct: number;
  salesComplete: boolean;
  missingSaleDays: number;
  onPaid: (p: Paid | null, staffId: string) => void;
  equipo?: React.ReactNode;
}) {
  const totals = payTotals(rows);
  const busy = useRef(new Set<string>()); // un toque a la vez por persona
  const kinds = useRef(new Map<string, "nomina" | "propina">());
  const [pending, setPending] = useState<Map<string, "nomina" | "propina">>(new Map()); // qué casilla guarda, para mostrar su estado
  const [pdfBusy, setPdfBusy] = useState(false);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [savingDeduction, setSavingDeduction] = useState(false);
  const deductionLock = useRef(false); // el estado no frena dos toques en el mismo render
  const deductionsTotal = round2(deductions.reduce((a, d) => a + d.amount, 0));
  const [ready, setReady] = useState<{ kind: "recibos" | "propinas" | "resumen"; file: File } | null>(null);

  /** Guarda lo pagado; si ya existia (otro dispositivo), devuelve lo que quedo guardado. */
  async function insert(v: Paid): Promise<Paid | null> {
    const db = createClient();
    const { data, error } = await db
      .from("week_payments")
      .upsert({ restaurant_id: restaurantId, week, ...v }, { onConflict: "restaurant_id,week,staff_id", ignoreDuplicates: true })
      .select(COLS);
    if (error) return null;
    if (data.length) return toPaid(data[0]);
    const { data: old, error: e2 } = await db.from("week_payments").select(COLS).eq("restaurant_id", restaurantId).eq("week", week).eq("staff_id", v.staff_id).maybeSingle();
    return e2 || !old ? null : toPaid(old);
  }

  async function toggle(r: PayRow) {
    const id = r.person.id;
    if (busy.current.has(id)) return;
    busy.current.add(id);
    kinds.current.set(id, "nomina");
    setPending(new Map(kinds.current));
    try {
      if (!r.paid) {
        const saved = await insert(pagoNomina(r, pool, totalPoints, new Date().toISOString()));
        if (saved) onPaid(saved, id);
        else toast.error(FAIL);
        return;
      }
      const before = r.paid;
      const { data, error } = await createClient().from("week_payments").delete().eq("restaurant_id", restaurantId).eq("week", week).eq("staff_id", id).select("id");
      // La politica oculta los firmados: 0 filas borradas (o el trigger) = ya firmado.
      if (error?.message.includes("firmado") || (!error && data.length === 0)) return void toast.error(SIGNED_MSG);
      if (error) return void toast.error(FAIL);
      onPaid(null, id);
      toast(`Se quitó el pago de ${r.person.name}`, {
        action: {
          label: "Deshacer",
          onClick: async () => {
            const back = await insert(before);
            if (back) onPaid(back, id);
            else toast.error(FAIL);
          },
        },
      });
    } finally {
      busy.current.delete(id);
      kinds.current.delete(id);
      setPending(new Map(kinds.current));
    }
  }

  /** Marca o quita "propina pagada" (un update, no un insert); al marcar congela la propina de hoy. */
  async function toggleTip(r: PayRow) {
    const id = r.person.id;
    if (!r.paid || busy.current.has(id)) return;
    busy.current.add(id);
    kinds.current.set(id, "propina");
    setPending(new Map(kinds.current));
    try {
      const mark = !r.paid.propina_paid_at;
      const patch = mark ? pagoPropina(r, pool, totalPoints, new Date().toISOString()) : { propina_paid_at: null };
      const db = createClient();
      const fila = () => db.from("week_payments").update(patch).eq("restaurant_id", restaurantId).eq("week", week).eq("staff_id", id).is("propina_signed_at", null);
      // Al marcar: solo si sigue sin pagar. Si ya se pagó en otro lado (el asistente, otro aparato) y esta pantalla no lo sabía, no se pisa lo guardado.
      const { data, error } = await (mark ? fila().is("propina_paid_at", null) : fila()).select(COLS);
      if (error?.message.includes("firmado")) return void toast.error(TIP_SIGNED);
      if (error) return void toast.error(FAIL);
      if (data.length === 0) {
        // 0 filas: la propina ya está firmada o la propina ya estaba pagada. Se relee para enseñar lo que quedó guardado.
        const { data: ya, error: e2 } = await db.from("week_payments").select(COLS).eq("restaurant_id", restaurantId).eq("week", week).eq("staff_id", id).maybeSingle();
        if (e2) return void toast.error(FAIL);
        onPaid(ya ? toPaid(ya) : null, id);
        if (!ya) return void toast.error("Ese pago se quitó desde otro aparato. Ya se ve lo que quedó guardado.");
        return void toast.error(!ya.propina_signed_at && ya.propina_paid_at ? "Esa propina ya estaba pagada. Ya se ve lo que quedó guardado." : TIP_SIGNED);
      }
      onPaid(toPaid(data[0]), id);
      if (!mark) {
        toast(`Se quitó la propina pagada de ${r.person.name}`, {
          action: { label: "Deshacer", onClick: () => void toggleTipBack(r) },
        });
      }
    } finally {
      busy.current.delete(id);
      kinds.current.delete(id);
      setPending(new Map(kinds.current));
    }
  }
  /** Deshacer de "quitar propina": regresa lo que estaba pagado (monto, bolsa, puntos y fecha), no la propina de hoy. */
  async function toggleTipBack(r: PayRow) {
    const antes = r.paid!;
    const patch = { propina: antes.propina, bolsa: antes.bolsa, puntos: antes.puntos, puntos_total: antes.puntos_total, propina_paid_at: antes.propina_paid_at };
    const { data, error } = await createClient().from("week_payments").update(patch).eq("restaurant_id", restaurantId).eq("week", week).eq("staff_id", r.person.id).is("propina_signed_at", null).is("propina_paid_at", null).select(COLS);
    if (error?.message.includes("firmado")) return void toast.error(TIP_SIGNED);
    if (error) return void toast.error(FAIL);
    if (data.length === 0) return void toast.error("No se pudo deshacer: ese pago ya cambió. Recarga para ver cómo quedó.");
    onPaid(toPaid(data[0]), r.person.id);
  }

  async function addDeduction(e: React.FormEvent) {
    e.preventDefault();
    if (deductionLock.current) return;
    const motivo = note.trim();
    if (motivo.length < 1 || motivo.length > 80) return void toast.error("Escribe el motivo (máximo 80 letras).");
    // "1,500" no se acepta: parseDecimal lo leería como 1.5.
    if (!/^\d+(\.\d{1,2})?$/.test(amount.trim())) return void toast.error("Escribe el monto sin comas, por ejemplo 1500 o 1500.50.");
    const monto = parseDecimal(amount);
    if (monto === null || monto <= 0) return void toast.error("El monto debe ser mayor que 0.");
    deductionLock.current = true;
    setSavingDeduction(true);
    const { data, error } = await createClient().from("tip_deductions").insert({ restaurant_id: restaurantId, week, amount: monto, note: motivo }).select("id, amount, note").single();
    deductionLock.current = false;
    setSavingDeduction(false);
    if (error || !data) return void toast.error("No se pudo guardar el descuento. Intenta de nuevo.");
    onDeductionAdded({ id: data.id, amount: Number(data.amount), note: data.note });
    setNote("");
    setAmount("");
    toast.success("Descuento agregado");
  }

  async function removeDeduction(d: Deduction) {
    if (deductionLock.current) return;
    deductionLock.current = true;
    setSavingDeduction(true);
    const { error } = await createClient().from("tip_deductions").delete().eq("id", d.id).eq("restaurant_id", restaurantId);
    deductionLock.current = false;
    setSavingDeduction(false);
    if (error) return void toast.error("No se pudo quitar el descuento. Intenta de nuevo.");
    onDeductionRemoved(d.id);
    toast.success("Descuento quitado");
  }

  // react-pdf se carga solo aqui para no entrar al bundle inicial.
  async function pdf(kind: "recibos" | "propinas" | "resumen") {
    setPdfBusy(true);
    try {
      if (kind !== "resumen") {
        const tipo = kind === "propinas" ? "propina" : "nomina";
        const [{ recibosPdfFile }, { conFirmas, fromPayRow }] = await Promise.all([import("./recibos-pdf"), import("./recibo")]);
        const recibos = await conFirmas(createClient(), rows.filter((r) => tipo === "nomina" || r.propina > 0).map((r) => fromPayRow(r, { week, days, points, expected, ajuste, rest, enCurso: reciboEnCurso, fijo }, tipo)));
        setReady({ kind, file: await recibosPdfFile({ restaurant: restaurantName, brand, recibos, fiscal }) });
      } else {
        const { nominaPdfFile } = await import("./nomina-pdf");
        setReady({ kind, file: await nominaPdfFile({ restaurant: restaurantName, brand, days, rows, totals, pool, grossPool, deductions: deductionsTotal, tipPct, pointValue, totalPoints, ingreso, fee }) });
      }
    } catch {
      toast.error("No se pudo crear el PDF. Intenta de nuevo.");
    }
    setPdfBusy(false);
  }

  return (
    <div className="grid gap-3 p-3">
      <p className="text-sm text-muted-foreground tabular-nums">
        {bolsaLine({ tipPct, fee, ingreso, gross: grossPool, deductions: deductionsTotal, net: pool, totalPoints, pointValue })}
      </p>
      <div className="surface grid gap-2 p-3">
        {deductions.length > 0 && (
          <ul>
            {deductions.map((d) => (
              <li key={d.id} className="flex min-h-11 items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{d.note}</span>
                <span className="tabular-nums">{money(d.amount)}</span>
                <Button type="button" variant="destructive" className="min-h-11" disabled={savingDeduction} aria-label={`Quitar descuento: ${d.note}`} onClick={() => removeDeduction(d)}>
                  Quitar
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={addDeduction} className="grid gap-2 sm:grid-cols-[1fr_8rem_auto]">
          <Input className="min-h-11" value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder="Motivo (ej. 7 vasos rotos)" aria-label="Motivo del descuento" disabled={savingDeduction} />
          <Input className="min-h-11" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="Monto" aria-label="Monto del descuento" disabled={savingDeduction} />
          <Button type="submit" className="min-h-11" disabled={savingDeduction}>Agregar descuento</Button>
        </form>
      </div>
      {equipo}
      <p className="min-h-5 px-1 text-xs text-muted-foreground" aria-live="polite">{espera}</p>
      {enCurso && (
        <p className={`flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${GOLD}`}>
          <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          Semana en curso: la nómina es lo ganado hasta hoy y sube cada día.
        </p>
      )}
      {!salesComplete && (
        <p className={`flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${GOLD}`}>
          <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          {`Propina provisional: falta la venta de ${missingSaleDays} ${missingSaleDays === 1 ? "día" : "días"}`}
        </p>
      )}

      <div className="surface overflow-hidden">
        {rows.length > 0 && (
          <div className="hidden grid-cols-[auto_1fr_auto] gap-x-3 border-b border-border px-4 py-1.5 text-xs text-muted-foreground sm:grid" aria-hidden>
            <span className="w-6" />
            <span />
            <span className={AMOUNTS}><span>Nómina</span><span>Propina</span><span>Total</span></span>
          </div>
        )}
        <ul>
          {rows.map((r) => {
            const n = r.paid?.dias ?? r.days;
            const waitKind = pending.get(r.person.id);
            const wait = !!waitKind;
            return (
              <li key={r.person.id} className="border-b border-border">
                <div className="grid min-h-14 grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 px-4 py-2 sm:grid-cols-[auto_1fr_auto]">
                  <span className="grid gap-1">
                    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                      <input
                        type="checkbox"
                        className="size-6 accent-[var(--brand)]"
                        checked={waitKind === "nomina" ? !r.paid : !!r.paid}
                        disabled={wait || !!espera || savingDeduction || nominaBloqueada(r.paid) || (!!r.paid?.propina_paid_at && r.paid.propina > 0)}
                        onChange={() => toggle(r)}
                        aria-label={`Nómina pagada: ${r.person.name}`}
                        title={nominaBloqueada(r.paid) ? SIGNED : undefined}
                      />
                      Nómina
                    </label>
                    {hasTip(r) && (
                      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                        <input
                          type="checkbox"
                          className="size-6 accent-[var(--brand)]"
                          checked={waitKind === "propina" ? !r.paid?.propina_paid_at : !!r.paid?.propina_paid_at}
                          disabled={wait || !!espera || savingDeduction || propinaBloqueada(r.paid)}
                          onChange={() => toggleTip(r)}
                          aria-label={`Propina pagada: ${r.person.name}`}
                          title={r.paid?.propina_signed_at ? TIP_SIGNED : undefined}
                        />
                        Propina
                      </label>
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-medium">
                      {r.person.name}
                      {!r.person.active && <span className="ml-2 text-xs font-normal text-muted-foreground">De baja</span>}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {r.person.area ?? "Sin área"} · {n} {r.person.fixed_weekly !== null ? (n === 1 ? "día" : "días") : n === 1 ? "asistencia" : "asistencias"}
                      {r.person.fixed_weekly !== null && " · Pago fijo"}
                      {wait && " · Guardando…"}
                    </span>
                    {r.paid &&
                      (r.paid.signed_at || r.paid.propina_signed_at ? (
                        <span className="block text-xs text-[color-mix(in_oklab,var(--ok)_65%,black)]">
                          {r.paid.signed_at && <span className="block">{firmadoCorto("Nómina", r.paid.signed_at)}</span>}
                          {r.paid.propina_signed_at && <span className="block">{firmadoCorto("Propina", r.paid.propina_signed_at)}</span>}
                          <span className="sr-only">. {SIGNED}</span>
                        </span>
                      ) : (
                        <span className="block text-xs text-muted-foreground">{r.person.user_id ? "En su buzón" : "Sin cuenta: imprime su recibo"}</span>
                      ))}
                  </span>
                  <span className={`col-start-2 text-sm tabular-nums sm:col-start-3 ${AMOUNTS}`}>
                    <span className="text-muted-foreground">
                      <span className={CAPTION}>Nómina</span>{money(r.nomina)}
                    </span>
                    <span className="text-muted-foreground">
                      <span className={CAPTION}>Propina</span>{r.propina > 0 ? money(r.propina) : "—"}
                    </span>
                    <span className="font-semibold">
                      <span className={`${CAPTION} font-normal`}>Total</span>{money(r.total)}
                    </span>
                  </span>
                  {/* Con propina 0 no hay recibo de propina y la segunda firma nunca llega: el aviso se queda, es la cifra que el dueño lleva al ± de la semana siguiente. */}
                  {r.now && !(r.paid?.signed_at && r.paid.propina_signed_at) && (
                    <span className={`col-start-2 rounded-lg px-2 py-1 text-xs sm:col-span-2 ${GOLD}`}>
                      {`Se pagó ${money(r.total)} · con los datos de hoy daría ${money(r.now.total)}`}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
          {rows.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">No hay nada que pagar todavía.</li>}
        </ul>
        <div className="grid gap-1 px-4 py-3 text-sm tabular-nums">
          <p className="flex justify-between"><span className="text-muted-foreground">Total nómina</span>{money(totals.nomina)}</p>
          <p className="flex justify-between"><span className="text-muted-foreground">Total propinas</span>{money(totals.propina)}</p>
          <p className="flex justify-between text-[15px] font-semibold"><span>Total a pagar</span>{money(totals.total)}</p>
          <p className="text-xs text-muted-foreground">Nómina {totals.paid} de {totals.payable} · Propina {totals.propinaPaid} de {totals.propinaPayable}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button className="h-auto min-h-11 whitespace-normal" disabled={pdfBusy || rows.length === 0} onClick={() => pdf("recibos")}>
          <FileSignature strokeWidth={1.75} aria-hidden />
          Recibos de nómina
        </Button>
        <Button className="h-auto min-h-11 whitespace-normal" disabled={pdfBusy || !rows.some((r) => r.propina > 0)} onClick={() => pdf("propinas")}>
          <FileSignature strokeWidth={1.75} aria-hidden />
          Recibos de propina
        </Button>
        <Button variant="outline" className="h-auto min-h-11 whitespace-normal" disabled={pdfBusy || rows.length === 0} onClick={() => pdf("resumen")}>
          <FileText strokeWidth={1.75} aria-hidden />
          Resumen
        </Button>
      </div>
      {/* Los recibos traen el sueldo de todos: se imprimen, no se mandan por WhatsApp. El resumen es para la contadora. */}
      {(ready?.kind === "recibos" || ready?.kind === "propinas") && <PdfReady file={ready.file} title="Recibos listos" onClose={() => setReady(null)} />}
      {ready?.kind === "resumen" && (
        <PdfReady file={ready.file} whatsapp={`Resumen de nómina y propinas de ${restaurantName} – ${weekWhen(days)}`} title="Resumen listo" onClose={() => setReady(null)} />
      )}
    </div>
  );
}
