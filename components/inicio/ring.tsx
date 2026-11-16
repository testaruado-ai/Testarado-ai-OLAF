import { pct } from "@/lib/format";

/** Porcentaje del arco: el numero del centro es el real, el arco no pasa de 0–100. */
export const ringArc = (value: number) => Math.min(100, Math.max(0, value));

/** `small`: anillo de 40 px para renglones de tabla; el caption solo va en el aria-label. */
export function Ring({ pct: value, tone, caption, small }: { pct: number; tone: "up" | "down" | "ref"; caption: string; small?: boolean }) {
  return (
    <div role="img" aria-label={`${pct(value)} ${caption}`} className="flex shrink-0 flex-col items-center gap-0.5">
      <div className={`relative ${small ? "size-10" : "size-12 sm:size-16"}`}>
        <svg viewBox="0 0 48 48" className="size-full -rotate-90" aria-hidden>
          <circle cx="24" cy="24" r="20" fill="none" stroke="var(--border)" strokeWidth="5" />
          {/* Con 0% el cap redondo dibujaria un punto. */}
          {ringArc(value) > 0 && (
            <circle
              cx="24"
              cy="24"
              r="20"
              fill="none"
              stroke={`var(--${tone})`}
              strokeWidth="5"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${ringArc(value)} 100`}
            />
          )}
        </svg>
        <span className={`absolute inset-0 grid place-items-center font-medium tabular-nums ${small ? "text-[10px]" : "text-[11px] sm:text-xs"}`} aria-hidden>
          {`${Math.round(value)}%`}
        </span>
      </div>
      {!small && <span className="text-[11px] text-muted-foreground" aria-hidden>{caption}</span>}
    </div>
  );
}
