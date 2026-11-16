"use client";

import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { dateEs, money } from "@/lib/format";
import { round2 } from "@/lib/reglas/dinero";
import { cashWithTips, daySale, weekTotals, type SaleDay } from "@/lib/reglas/ventas";
import { isoWeekday } from "./types";

type Field = "cash" | "cash_tips" | "debit" | "credit";
const FIELDS: { key: Field; label: string }[] = [
  { key: "cash", label: "Ingreso" },
  { key: "cash_tips", label: "Propina" },
  { key: "debit", label: "Débito" },
  { key: "credit", label: "Crédito" },
];

const empty = (day: string): SaleDay => ({ day, cash: 0, cash_tips: 0, debit: 0, credit: 0 });
const card = (d: SaleDay) => round2(d.debit + d.credit);

function Cell({ value, label, onCommit }: { value: number; label: string; onCommit: (n: number) => Promise<void> }) {
  return (
    // key = valor guardado: si cambia por fuera, el input se remonta con el nuevo valor.
    <input
      key={value}
      className="h-11 w-full min-w-24 rounded-lg border border-input bg-white px-2.5 text-right text-base outline-none placeholder:text-muted-foreground/60 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
      inputMode="decimal"
      placeholder="0"
      aria-label={label}
      defaultValue={value === 0 ? "" : String(value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={async (e) => {
        const el = e.currentTarget;
        const raw = el.value.trim().replace(/[$,\s]/g, "");
        if (raw !== "" && !/^\d+(\.\d{1,2})?$/.test(raw)) {
          toast.error("Escribe un monto válido, por ejemplo 1250.50");
          el.focus();
          return;
        }
        const n = raw === "" ? 0 : Number(raw);
        if (n !== value) await onCommit(n);
      }}
    />
  );
}

export function VentasTab({ restaurantId, days, sales, closedWeekdays, onSaved }: {
  restaurantId: string;
  days: string[];
  sales: Record<string, SaleDay>;
  closedWeekdays: number[];
  onSaved: (day: string, field: Field, value: number) => void;
}) {
  const rows = days.map((d) => sales[d] ?? empty(d));
  const t = weekTotals(rows);
  const sum = (f: Field) => round2(rows.reduce((a, r) => a + r[f], 0));
  const isClosed = (d: string) => closedWeekdays.includes(isoWeekday(d));
  const totEf = round2(t.cash + t.cashTips);

  async function save(day: string, field: Field, n: number) {
    // Solo la columna cambiada: ON CONFLICT no toca las demas (default 0 al insertar), asi que dos guardados seguidos no se pisan.
    const { data, error } = await createClient()
      .from("sales_days")
      .upsert({ restaurant_id: restaurantId, day, [field]: n } as { restaurant_id: string; day: string; cash?: number }, { onConflict: "restaurant_id,day" })
      .select(field)
      .single();
    if (error || !data) {
      toast.error("No se pudo guardar la venta. Intenta de nuevo.");
      return;
    }
    onSaved(day, field, Number((data as Record<Field, number>)[field]));
  }

  const cell = (r: SaleDay, f: (typeof FIELDS)[number]) => (
    <Cell label={`${f.label}, ${dateEs(r.day)}`} value={r[f.key]} onCommit={(n) => save(r.day, f.key, n)} />
  );

  return (
    <div className="grid gap-4">
      <div className="surface hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b border-border">
              <th rowSpan={2} className="px-3 py-2 text-left font-medium">Día</th>
              <th colSpan={2} className="px-3 pt-2 font-medium">Efectivo</th>
              <th rowSpan={2} className="px-3 py-2 text-right font-medium">Tot. Ef.</th>
              <th colSpan={2} className="px-3 pt-2 font-medium">Tarjeta</th>
              <th rowSpan={2} className="px-3 py-2 text-right font-medium">Tot. Tj.</th>
              <th rowSpan={2} className="px-3 py-2 text-right font-medium">Total día</th>
            </tr>
            <tr className="border-b border-border">
              {FIELDS.map((f) => (
                <th key={f.key} className="px-3 pb-2 text-right font-medium">{f.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) =>
              isClosed(r.day) ? (
                <tr key={r.day} className="border-b border-border text-muted-foreground">
                  <td className="px-3 py-2 whitespace-nowrap capitalize">{dateEs(r.day)}</td>
                  <td colSpan={7} className="px-3 py-2 text-center">Cerrado</td>
                </tr>
              ) : (
                <tr key={r.day} className="border-b border-border">
                  <td className="px-3 py-2 whitespace-nowrap capitalize">{dateEs(r.day)}</td>
                  <td className="px-2 py-1.5">{cell(r, FIELDS[0])}</td>
                  <td className="px-2 py-1.5">{cell(r, FIELDS[1])}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{money(cashWithTips(r))}</td>
                  <td className="px-2 py-1.5">{cell(r, FIELDS[2])}</td>
                  <td className="px-2 py-1.5">{cell(r, FIELDS[3])}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{money(card(r))}</td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums">{money(daySale(r))}</td>
                </tr>
              ),
            )}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td className="px-3 py-3">TOTAL</td>
              <td className="px-3 py-3 text-right tabular-nums">{money(t.cash)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{money(t.cashTips)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{money(totEf)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{money(sum("debit"))}</td>
              <td className="px-3 py-3 text-right tabular-nums">{money(sum("credit"))}</td>
              <td className="px-3 py-3 text-right tabular-nums">{money(t.card)}</td>
              <td className="px-3 py-3 text-right tabular-nums">{money(t.total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <ul className="grid gap-3 md:hidden">
        {rows.map((r) => (
          <li key={r.day} className="surface p-3">
            <p className="text-[15px] font-medium capitalize">{dateEs(r.day)}</p>
            {isClosed(r.day) ? (
              <p className="mt-1 text-sm text-muted-foreground">Cerrado</p>
            ) : (
              <>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {FIELDS.map((f) => (
                    <label key={f.key} className="grid gap-1 text-xs text-muted-foreground">
                      {f.label}
                      {cell(r, f)}
                    </label>
                  ))}
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-xs text-muted-foreground">
                  {(
                    [
                      ["Tot. Ef.", cashWithTips(r)],
                      ["Tot. Tj.", card(r)],
                      ["Total día", daySale(r)],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd className="text-sm font-medium text-foreground tabular-nums">{money(v)}</dd>
                    </div>
                  ))}
                </dl>
              </>
            )}
          </li>
        ))}
        <li className="surface grid grid-cols-3 gap-2 p-3 text-xs text-muted-foreground">
          <p className="col-span-3 text-[15px] font-semibold text-foreground">TOTAL</p>
          <div><p>Tot. Ef.</p><p className="text-sm font-semibold text-foreground tabular-nums">{money(totEf)}</p></div>
          <div><p>Tot. Tj.</p><p className="text-sm font-semibold text-foreground tabular-nums">{money(t.card)}</p></div>
          <div><p>Total día</p><p className="text-sm font-semibold text-foreground tabular-nums">{money(t.total)}</p></div>
        </li>
      </ul>
    </div>
  );
}
