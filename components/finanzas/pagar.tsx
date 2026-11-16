"use client";

import { useRef, useState } from "react";
import { FileSignature, FileText, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { weekWhen } from "@/components/horarios/horario";
import { PdfReady } from "@/components/vinos/pdf-ready";
import { money } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { Brand } from "@/lib/tenant";
import { payTotals, type Paid, type PayRow } from "./cierre";
import type { Points } from "./types";

const GOLD = "bg-ref/15 text-[color-mix(in_oklab,var(--ref)_60%,black)]";
const AMOUNTS = "grid grid-cols-3 gap-2 sm:w-72 sm:text-right"; // misma rejilla en filas y encabezado
const CAPTION = "block text-[11px] text-muted-foreground sm:hidden";
const COLS = "staff_id, dias, puntos, nomina, propina, sueldo_mensual, pago_fijo, bolsa, puntos_total, signed_at, signed_name";
const FAIL = "No se pudo guardar el pago. Intenta de nuevo.";
const SIGNED = "Firmado: ya no se puede quitar";
const num = (x: number | null | undefined) => (x == null ? null : Number(x));
const toPaid = (r: Paid): Paid => ({
  staff_id: r.staff_id, dias: Number(r.dias), puntos: Number(r.puntos), nomina: Number(r.nomina), propina: Number(r.propina),
  sueldo_mensual: num(r.sueldo_mensual), pago_fijo: r.pago_fijo ?? null, bolsa: num(r.bolsa), puntos_total: num(r.puntos_total),
  signed_at: r.signed_at ?? null, signed_name: r.signed_name ?? null,
});
const stamp = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Mexico_City" });
/** "Firmado 16 nov, 10:42" */
const firmadoCorto = (iso: string) => {
  const p = Object.fromEntries(stamp.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `Firmado ${p.day} ${p.month.replace(".", "")}, ${p.hour}:${p.minute}`;
};

export function Pagar({ restaurantId, restaurantName, brand, week, days, rows, points, expected, ajuste, pointValue, totalPoints, pool, weekSale, tipPct, salesComplete, missingSaleDays, onPaid, equipo }: {
  restaurantId: string;
  restaurantName: string;
  brand: Brand;
  week: string;
  days: string[];
  rows: PayRow[];
  /** Asistencia por dia: los recibos dicen que dias vino cada quien. */
  points: Points;
  /** Dias que a cada quien le tocaba venir: el recibo marca faltas y descansos. */
  expected: (id: string, day: string) => boolean;
  ajuste: Record<string, number>;
  pointValue: number;
  totalPoints: number;
  pool: number;
  weekSale: number;
  tipPct: number;
  salesComplete: boolean;
  missingSaleDays: number;
  onPaid: (p: Paid | null, staffId: string) => void;
  equipo?: React.ReactNode;
}) {
  const totals = payTotals(rows);
  const busy = useRef(new Set<string>()); // un toque a la vez por persona
  const [pending, setPending] = useState<Set<string>>(new Set()); // solo para mostrar "Guardando…"
  const [pdfBusy, setPdfBusy] = useState(false);
  const [ready, setReady] = useState<{ kind: "recibos" | "resumen"; file: File } | null>(null);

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
    setPending(new Set(busy.current));
    try {
      if (!r.paid) {
        const saved = await insert({
          staff_id: id, dias: r.days, puntos: r.points, nomina: r.nomina, propina: r.propina,
          sueldo_mensual: r.person.monthly_salary, pago_fijo: r.person.fixed_weekly !== null, bolsa: pool, puntos_total: totalPoints,
        });
        if (saved) onPaid(saved, id);
        else toast.error(FAIL);
        return;
      }
      const before = r.paid;
      const { data, error } = await createClient().from("week_payments").delete().eq("restaurant_id", restaurantId).eq("week", week).eq("staff_id", id).select("id");
      // La politica oculta los firmados: 0 filas borradas (o el trigger) = ya firmado.
      if (error?.message.includes("firmado") || (!error && data.length === 0)) return void toast.error("Ya está firmado, no se puede quitar.");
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
      setPending(new Set(busy.current));
    }
  }

  // react-pdf se carga solo aqui para no entrar al bundle inicial.
  async function pdf(kind: "recibos" | "resumen") {
    setPdfBusy(true);
    try {
      if (kind === "recibos") {
        const [{ recibosPdfFile }, { fromPayRow }] = await Promise.all([import("./recibos-pdf"), import("./recibo")]);
        const recibos = rows.map((r) => fromPayRow(r, { week, days, points, pool, totalPoints, expected, ajuste }));
        setReady({ kind, file: await recibosPdfFile({ restaurant: restaurantName, brand, recibos }) });
      } else {
        const { nominaPdfFile } = await import("./nomina-pdf");
        setReady({ kind, file: await nominaPdfFile({ restaurant: restaurantName, brand, days, rows, totals, pool, tipPct, pointValue, totalPoints, weekSale }) });
      }
    } catch {
      toast.error("No se pudo crear el PDF. Intenta de nuevo.");
    }
    setPdfBusy(false);
  }

  return (
    <div className="grid gap-3 p-3">
      <p className="text-sm text-muted-foreground tabular-nums">
        {`Bolsa ${Math.round(tipPct * 1000) / 10}% de ${money(weekSale)} = ${money(pool)} · ${totalPoints} puntos · ${money(pointValue)} el punto`}
      </p>
      {equipo}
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
            const wait = pending.has(r.person.id);
            return (
              <li key={r.person.id} className="border-b border-border">
                <label className="grid min-h-14 cursor-pointer grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 px-4 py-2 sm:grid-cols-[auto_1fr_auto]">
                  <input
                    type="checkbox"
                    className="size-6 accent-[var(--brand)]"
                    checked={wait ? !r.paid : !!r.paid}
                    disabled={wait || !!r.paid?.signed_at}
                    onChange={() => toggle(r)}
                    aria-label={r.paid?.signed_at ? `${SIGNED}: ${r.person.name}` : `Pagado: ${r.person.name}`}
                    title={r.paid?.signed_at ? SIGNED : undefined}
                  />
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
                      (r.paid.signed_at ? (
                        <span className="block text-xs text-[color-mix(in_oklab,var(--ok)_65%,black)]">
                          {firmadoCorto(r.paid.signed_at)}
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
                  {r.now && !r.paid?.signed_at && (
                    <span className={`col-start-2 rounded-lg px-2 py-1 text-xs sm:col-span-2 ${GOLD}`}>
                      {`Se pagó ${money(r.total)} · con la asistencia de hoy daría ${money(r.now.total)}`}
                    </span>
                  )}
                </label>
              </li>
            );
          })}
          {rows.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">No hay nada que pagar todavía.</li>}
        </ul>
        <div className="grid gap-1 px-4 py-3 text-sm tabular-nums">
          <p className="flex justify-between"><span className="text-muted-foreground">Total nómina</span>{money(totals.nomina)}</p>
          <p className="flex justify-between"><span className="text-muted-foreground">Total propinas</span>{money(totals.propina)}</p>
          <p className="flex justify-between text-[15px] font-semibold"><span>Total a pagar</span>{money(totals.total)}</p>
          <p className="text-xs text-muted-foreground">{totals.paid} de {totals.payable} {totals.payable === 1 ? "pagado" : "pagados"}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button className="h-auto min-h-11 whitespace-normal" disabled={pdfBusy || rows.length === 0} onClick={() => pdf("recibos")}>
          <FileSignature strokeWidth={1.75} aria-hidden />
          Recibos para firmar
        </Button>
        <Button variant="outline" className="h-auto min-h-11 whitespace-normal" disabled={pdfBusy || rows.length === 0} onClick={() => pdf("resumen")}>
          <FileText strokeWidth={1.75} aria-hidden />
          Resumen
        </Button>
      </div>
      {/* Los recibos traen el sueldo de todos: se imprimen, no se mandan por WhatsApp. El resumen es para la contadora. */}
      {ready?.kind === "recibos" && <PdfReady file={ready.file} title="Recibos listos" onClose={() => setReady(null)} />}
      {ready?.kind === "resumen" && (
        <PdfReady file={ready.file} whatsapp={`Resumen de nómina y propinas de ${restaurantName} – ${weekWhen(days)}`} title="Resumen listo" onClose={() => setReady(null)} />
      )}
    </div>
  );
}
