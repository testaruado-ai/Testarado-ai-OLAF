import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { shiftWeek, weekDays } from "@/lib/reglas/semana";

const fmt = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });
const d = (iso: string) => fmt.format(new Date(`${iso}T00:00:00Z`)).replace(".", "");

const btn =
  "inline-flex size-11 items-center justify-center rounded-xl border border-border bg-white outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";

/** "Semana del 9 al 15 nov" con flechas; navega con links (?semana=). */
export function WeekPicker({ slug, week, path = "finanzas" }: { slug: string; week: string; path?: string }) {
  const days = weekDays(week);
  const [from, to] = [d(days[0]), d(days[6])];
  const label = from.split(" ")[1] === to.split(" ")[1] ? `${from.split(" ")[0]} al ${to}` : `${from} al ${to}`;
  const href = (w: string) => `/${slug}/${path}?semana=${w}`;
  return (
    <div className="flex items-center gap-2">
      <Link href={href(shiftWeek(week, -1))} className={btn} aria-label="Semana anterior">
        <ChevronLeft className="size-5" strokeWidth={1.75} aria-hidden />
      </Link>
      <p className="min-w-44 text-center text-[15px] font-medium">Semana del {label}</p>
      <Link href={href(shiftWeek(week, 1))} className={btn} aria-label="Semana siguiente">
        <ChevronRight className="size-5" strokeWidth={1.75} aria-hidden />
      </Link>
    </div>
  );
}
