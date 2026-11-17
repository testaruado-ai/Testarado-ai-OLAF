"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { dateEs } from "@/lib/format";

/** Elige la semana del pedido; la guarda en `?semana=`. */
export function WeekSelect({ week, weeks }: { week: string; weeks: string[] }) {
  const router = useRouter();
  // En celular la otra semana tarda en cargar: mientras, se bloquea y gira.
  const [pending, startTransition] = useTransition();
  const label = (w: string) => `Semana del ${dateEs(w)}`;
  return (
    <Select value={week} disabled={pending} onValueChange={(w) => w && startTransition(() => router.push(`?semana=${w}`))}>
      {/* data-[size=default]: la variante trae h-8 y le gana a h-11 */}
      <SelectTrigger className="w-full bg-white text-base data-[size=default]:h-11" aria-label="Semana">
        <SelectValue>{label(week)}</SelectValue>
        {pending && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
      </SelectTrigger>
      <SelectContent>
        {weeks.map((w) => (
          <SelectItem key={w} value={w} className="min-h-11 text-base">
            {label(w)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
