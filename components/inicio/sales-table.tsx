import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { isoWeekday } from "@/components/finanzas/types";
import { money } from "@/lib/format";
import { round2 } from "@/lib/reglas/dinero";
import { cashWithTips, dayTone, daySale, saleAverage, weekTotals, type SaleDay, type Tone } from "@/lib/reglas/ventas";

const dayLabel = new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", timeZone: "UTC" });
// En celular y iPad solo Dia, Tot. Ef., Tot. Tj. y Total dia; el desglose aparece desde xl,
// porque a 1024 px con el menu lateral la tabla completa cortaba "Total dia".
const wide = "hidden xl:table-cell";
const cell = "px-1.5 py-2 text-right md:px-2 whitespace-nowrap tabular-nums";
const card = (r: SaleDay) => round2(r.debit + r.credit);

function SaleBar({ sale, max, tone }: { sale: number; max: number; tone: Tone | null }) {
  if (!tone) return null;
  return (
    <span aria-hidden className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-muted xl:block">
      <span className={`block h-full ${tone === "up" ? "bg-up" : "bg-down"}`} style={{ width: `${(sale / max) * 100}%` }} />
    </span>
  );
}

/** Ventas de la semana en formato A10, solo lectura (la captura vive en Finanzas). */
export function SalesTable({ rows, closedWeekdays, slug }: { rows: SaleDay[]; closedWeekdays: number[]; slug: string }) {
  const t = weekTotals(rows);
  const sum = (f: "debit" | "credit") => round2(rows.reduce((a, r) => a + r[f], 0));
  const open = rows.filter((r) => !closedWeekdays.includes(isoWeekday(r.day)));
  // Promedio sobre todos los dias, igual que la grafica y las mini barras, para que un dia tenga el mismo tono en los tres.
  const avg = saleAverage(rows.map(daySale));
  const max = Math.max(0, ...open.map(daySale));
  const day = (d: string) => dayLabel.format(new Date(`${d}T00:00:00Z`));

  return (
    <section className="surface overflow-hidden" aria-labelledby="ventas-semana">
      <div className="flex items-center justify-between gap-3 py-1 pr-2 pl-4">
        <h2 id="ventas-semana" className="text-[15px] font-medium">Ventas de la semana</h2>
        <Link
          href={`/${slug}/finanzas`}
          className="inline-flex min-h-11 items-center gap-0.5 rounded-xl px-2 text-sm font-medium text-primary outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Ver finanzas
          <ChevronRight className="size-4" strokeWidth={1.75} aria-hidden />
        </Link>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs md:text-sm">
          <thead className="border-y border-border text-xs text-muted-foreground">
            <tr>
              <th rowSpan={2} className="py-2 pr-2 pl-4 text-left align-bottom font-medium">Día</th>
              <th colSpan={2} className={`${wide} border-b border-border px-2 pt-2 pb-1 text-center font-medium`}>Efectivo</th>
              <th rowSpan={2} className="px-1.5 py-2 text-right align-bottom font-medium md:px-2">Tot. Ef.</th>
              <th colSpan={2} className={`${wide} border-b border-border px-2 pt-2 pb-1 text-center font-medium`}>Tarjeta</th>
              <th rowSpan={2} className="px-1.5 py-2 text-right align-bottom font-medium md:px-2">Tot. Tj.</th>
              <th rowSpan={2} className="py-2 pr-4 pl-1.5 text-right align-bottom font-medium md:pl-2">Total día</th>
            </tr>
            <tr>
              {["Ingreso", "Propina", "Débito", "Crédito"].map((l) => (
                <th key={l} className={`${wide} px-2 pb-2 text-right font-medium`}>{l}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) =>
              closedWeekdays.includes(isoWeekday(r.day)) ? (
                <tr key={r.day} className="border-b border-border text-muted-foreground">
                  <td className="py-2 pr-2 pl-4 whitespace-nowrap">{day(r.day)}</td>
                  <td colSpan={7} className="px-2 py-2 text-center">Cerrado</td>
                </tr>
              ) : (
                <tr key={r.day} className="border-b border-border">
                  <td className="py-2 pr-2 pl-4 whitespace-nowrap">{day(r.day)}</td>
                  <td className={`${wide} ${cell}`}>{money(r.cash)}</td>
                  <td className={`${wide} ${cell}`}>{money(r.cash_tips)}</td>
                  <td className={cell}>{money(cashWithTips(r))}</td>
                  <td className={`${wide} ${cell}`}>{money(r.debit)}</td>
                  <td className={`${wide} ${cell}`}>{money(r.credit)}</td>
                  <td className={cell}>{money(card(r))}</td>
                  <td className={`${cell} pr-4 font-medium`}>
                    <div className="flex items-center justify-end gap-2">
                      <SaleBar sale={daySale(r)} max={max} tone={dayTone(daySale(r), avg)} />
                      {money(daySale(r))}
                    </div>
                  </td>
                </tr>
              ),
            )}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td className="py-3 pr-2 pl-4">TOTAL</td>
              <td className={`${wide} ${cell}`}>{money(t.cash)}</td>
              <td className={`${wide} ${cell}`}>{money(t.cashTips)}</td>
              <td className={cell}>{money(round2(t.cash + t.cashTips))}</td>
              <td className={`${wide} ${cell}`}>{money(sum("debit"))}</td>
              <td className={`${wide} ${cell}`}>{money(sum("credit"))}</td>
              <td className={cell}>{money(t.card)}</td>
              <td className={`${cell} pr-4`}>{money(t.total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
