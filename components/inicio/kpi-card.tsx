"use client";

import { useEffect } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { money, num, pct } from "@/lib/format";

const FORMAT = { money, pct, num: (n: number) => num(Math.round(n)) };

/** Cuenta de 0 (o del valor anterior) al valor; sin animacion con reduced motion. */
function CountUp({ value, format }: { value: number; format: keyof typeof FORMAT }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => FORMAT[format](v));
  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { duration: 0.6, ease: "easeOut" });
    return () => c.stop();
  }, [mv, value, reduce]);
  return (
    <>
      <motion.span aria-hidden>{text}</motion.span>
      <span className="sr-only">{FORMAT[format](value)}</span>
    </>
  );
}

export function KpiCard({ label, value, format, deltaPct, invert, hint, icon, spark, ring }: {
  label: string;
  value: number | null;
  format: keyof typeof FORMAT;
  /** undefined: sin fila de cambio; null: no hay semana anterior con que comparar. */
  deltaPct?: number | null;
  /** Subir es malo (p. ej. nomina): la subida va en el tono negativo y la bajada en el normal. */
  invert?: boolean;
  hint?: string;
  icon: React.ReactNode;
  /** Mini barras entre la cifra y la fila de cambio. */
  spark?: React.ReactNode;
  /** Anillo a la derecha, en lugar del icono. */
  ring?: React.ReactNode;
}) {
  const down = deltaPct != null && deltaPct < 0;
  const bad = invert ? deltaPct != null && deltaPct > 0 : down;
  const Arrow = down ? ArrowDownRight : ArrowUpRight;
  // Con anillo: rejilla; el anillo va arriba a la derecha junto a la etiqueta y el resto ocupa todo el ancho (la columna sola no alcanza para la cifra).
  const span = ring ? "col-span-2" : "";
  return (
    <div className={`glass @container min-w-0 p-4 ${ring ? "grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2" : "flex flex-col gap-2"}`}>
      <div className="flex items-start justify-between gap-2 text-muted-foreground">
        <p className="text-xs leading-snug font-medium sm:text-sm">{label}</p>
        {!ring && <span className="shrink-0 [&_svg]:size-5" aria-hidden>{icon}</span>}
      </div>
      {ring && <div className="col-start-2 row-start-1">{ring}</div>}
      {/* La cifra escala con el ancho de la tarjeta (cqi): "$139,296.00" mide ~5.9em y no debe salirse en iPad */}
      <p className={`font-display text-[clamp(1.25rem,16cqi,2.25rem)] leading-none tabular-nums ${span}`}>
        {value === null ? "—" : <CountUp value={value} format={format} />}
      </p>
      {spark}
      {deltaPct !== undefined && (
        <p className={`flex flex-wrap items-center gap-x-1 text-xs ${span}`}>
          {deltaPct === null ? (
            <span className="text-muted-foreground">— sin semana anterior</span>
          ) : (
            <>
              <span
                className={`inline-flex items-center gap-0.5 font-medium ${bad ? "text-[color-mix(in_oklab,var(--destructive)_70%,var(--brand))]" : "text-primary"}`}
              >
                <Arrow className="size-4" strokeWidth={1.75} aria-hidden />
                <span className="sr-only">{down ? "Bajó" : "Subió"}</span>
                {pct(Math.abs(deltaPct))}
              </span>
              <span className="text-muted-foreground">vs semana anterior</span>
            </>
          )}
        </p>
      )}
      {hint && <p className={`text-xs text-muted-foreground ${span}`}>{hint}</p>}
    </div>
  );
}
