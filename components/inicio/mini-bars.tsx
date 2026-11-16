import type { Tone } from "@/lib/reglas/ventas";

const NEUTRAL = "color-mix(in oklab, var(--up) 55%, white)";

export function MiniBars({ values, tones }: { values: number[]; tones?: (Tone | null)[] }) {
  const max = Math.max(...values, 0);
  return (
    <div className="flex h-7 items-end gap-1" aria-hidden>
      {values.map((v, i) => {
        const tone = tones?.[i];
        return (
          <span
            key={i}
            className={`flex-1 ${v > 0 ? "rounded-t-sm" : ""}`}
            style={{
              height: v > 0 ? `${(v / max) * 100}%` : 2,
              background: v > 0 ? (tones ? (tone ? `var(--${tone})` : "var(--border)") : NEUTRAL) : "var(--border)",
            }}
          />
        );
      })}
    </div>
  );
}
