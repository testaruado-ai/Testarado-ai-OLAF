import { AREAS } from "@/components/pedido/types";
import { Progress } from "@/components/ui/progress";
import { dateEs } from "@/lib/format";
import type { Panel } from "@/lib/panel";
import { Ring } from "./ring";

const label = (area: string) => AREAS.find((a) => a.key === area)?.label ?? area;

/** Se estira a la altura de Alertas de barra (h-full) y reparte sus renglones en ese alto. */
export function OrderProgressTable({ rows, semana }: { rows: Panel["pedidoPorArea"]; semana: string | null }) {
  return (
    <section className="surface flex h-full flex-col overflow-hidden" aria-labelledby="pedido-area">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-4 pt-4 pb-3">
        <h2 id="pedido-area" className="text-[15px] font-medium">Pedido por área</h2>
        {semana && <p className="text-xs text-muted-foreground">Semana del {dateEs(semana)}</p>}
      </div>
      {rows.length === 0 ? (
        <p className="px-4 pb-5 text-sm text-muted-foreground">{semana ? "Sin renglones todavía" : "Sin pedido esta semana"}</p>
      ) : (
        <ul className="flex flex-1 flex-col border-t border-border">
          {rows.map((r) => (
            <li key={r.area} className="flex min-h-16 flex-1 items-center gap-3 border-b border-border px-4 last:border-b-0">
              <span className="w-20 shrink-0 text-sm font-medium">{label(r.area)}</span>
              <Ring pct={r.pct} tone="up" caption="recibido" small />
              <Progress
                value={r.pct}
                aria-label={`${label(r.area)}: ${r.pct}% recibido`}
                className="min-w-12 flex-1 [&_[data-slot=progress-indicator]]:bg-up"
              />
              <span className="ml-auto shrink-0 text-sm text-muted-foreground tabular-nums">
                {r.recibido} de {r.total}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
