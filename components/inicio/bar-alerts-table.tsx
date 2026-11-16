import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { num } from "@/lib/format";
import type { Panel } from "@/lib/panel";

export function BarAlertsTable({ rows, total, slug }: { rows: Panel["alertasBarra"]; total: number; slug: string }) {
  return (
    <section className="surface overflow-hidden" aria-labelledby="alertas-barra">
      <div className="flex items-center justify-between gap-3 py-1 pr-2 pl-4">
        <h2 id="alertas-barra" className="text-[15px] font-medium">
          Alertas de barra
          {total > rows.length && <span className="ml-2 text-xs font-normal text-muted-foreground">{rows.length} de {total}</span>}
        </h2>
        <Link
          href={`/${slug}/barra`}
          className="inline-flex min-h-11 items-center gap-0.5 rounded-xl px-2 text-sm font-medium text-primary outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Ver barra
          <ChevronRight className="size-4" strokeWidth={1.75} aria-hidden />
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 pb-5 text-sm text-muted-foreground">Sin alertas: todo arriba del mínimo</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4 text-xs text-muted-foreground">Producto</TableHead>
              <TableHead className="text-right text-xs text-muted-foreground">Existencia</TableHead>
              <TableHead className="text-right text-xs text-muted-foreground">Mín.</TableHead>
              <TableHead className="pr-4 text-right text-xs text-muted-foreground">Sugerido</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id} className="h-12">
                <TableCell className="pl-4 whitespace-normal">{r.name}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  <div className="flex items-center justify-end gap-2">
                    <span aria-hidden className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-muted sm:block">
                      <span className="block h-full bg-down" style={{ width: `${(r.min > 0 ? Math.min(r.stock / r.min, 1) : 0) * 100}%` }} />
                    </span>
                    <span className="w-9">{num(r.stock)}</span>
                  </div>
                </TableCell>
                <TableCell className="text-right text-muted-foreground tabular-nums">{num(r.min)}</TableCell>
                <TableCell className="pr-4 text-right tabular-nums">
                  {r.sugerido > 0 ? (
                    <>
                      {num(r.sugerido)} <span className="text-xs text-muted-foreground">{r.unit}</span>
                    </>
                  ) : (
                    "—"
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
