import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { agrupar, frase, hora, type Evento } from "@/lib/actividad";

/** Las 6 últimas cosas del día, agrupadas. `eventos` viene de nuevo a viejo. */
export function LoUltimo({ eventos, nombres, slug, timezone }: {
  eventos: Evento[];
  nombres: Record<string, string>;
  slug: string;
  timezone: string;
}) {
  const grupos = agrupar(eventos).slice(0, 6);
  return (
    <section className="surface overflow-hidden" aria-labelledby="lo-ultimo">
      <div className="flex items-center justify-between gap-3 py-1 pr-2 pl-4">
        <h2 id="lo-ultimo" className="text-[15px] font-medium">Lo último</h2>
        <Link
          href={`/${slug}/actividad`}
          className="inline-flex min-h-11 items-center gap-0.5 rounded-xl px-2 text-sm font-medium text-primary outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Ver todo
          <ChevronRight className="size-4" strokeWidth={1.75} aria-hidden />
        </Link>
      </div>
      {grupos.length === 0 ? (
        <p className="px-4 pb-5 text-sm text-muted-foreground">Todavía no hay actividad hoy.</p>
      ) : (
        <ul className="divide-y border-t">
          {grupos.map((g) => (
            <li key={g.ids[0]} className="flex items-start gap-3 px-4 py-2.5 text-sm">
              <span className="w-12 shrink-0 text-muted-foreground tabular-nums">{hora(g.hasta, timezone)}</span>
              <span className="min-w-0 flex-1">
                <b className="font-semibold">{g.actor ? (nombres[g.actor] ?? "Alguien") : "Sistema"}</b> {frase(g)}
              </span>
              {g.delicado && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-ref" role="img" aria-label="Delicado" />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
