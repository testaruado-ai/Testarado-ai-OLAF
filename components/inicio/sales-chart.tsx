"use client";

import { Bar, CartesianGrid, Cell, ComposedChart, Line, ReferenceLine, XAxis, YAxis } from "recharts";
import { useReducedMotion } from "motion/react";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { dateEs, money } from "@/lib/format";
import type { Panel } from "@/lib/panel";
import { dayTone, saleAverage } from "@/lib/reglas/ventas";

const config = {
  actual: { label: "Esta semana", color: "var(--brand)" },
  anterior: { label: "Semana pasada", color: "var(--ref)" },
} satisfies ChartConfig;

const compact = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", notation: "compact", maximumFractionDigits: 0 });

export function SalesChart({ data }: { data: NonNullable<Panel["ventaDiaria"]> }) {
  const reduce = useReducedMotion() ?? false;
  const avg = saleAverage(data.map((d) => d.actual));
  // Martes en la mañana (o sin capturar): todas las barras en $0 y la gráfica parece rota.
  const sinVenta = data.every((d) => d.actual === 0);
  return (
    <section className="surface p-4 md:p-5" aria-labelledby="venta-diaria">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="venta-diaria" className="text-[15px] font-medium">Venta diaria</h2>
        <p className="text-xs text-muted-foreground">Contra el promedio de la semana</p>
      </div>
      <div className="relative mt-3">
        {sinVenta && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
            <p className="rounded-full bg-background/85 px-3 py-1.5 text-sm text-muted-foreground backdrop-blur">
              Todavía no hay venta capturada esta semana
            </p>
          </div>
        )}
        <ChartContainer config={config} className="aspect-auto h-64 w-full">
          <ComposedChart data={data} margin={{ top: 8, right: 52, left: 4, bottom: 0 }} accessibilityLayer>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis width={56} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact.format(v)} />
            <ChartTooltip
              cursor={false}
              content={
                <ChartTooltipContent
                  labelFormatter={(_, p) => (p[0]?.payload?.day ? dateEs(p[0].payload.day) : "")}
                  formatter={(v, name, item) => {
                    const tone = name === "actual" ? dayTone(item.payload.actual, avg) : null;
                    return (
                      <div className="flex w-full flex-wrap items-center gap-x-2">
                        <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: tone ? `var(--${tone})` : item.color }} />
                        <span className="text-muted-foreground">{config[name as keyof typeof config]?.label}</span>
                        <span className="ml-auto pl-3 font-medium text-foreground tabular-nums">{money(Number(v))}</span>
                        {tone && <span className="w-full pl-[18px] text-muted-foreground">{tone === "up" ? "Arriba del promedio" : "Abajo del promedio"}</span>}
                      </div>
                    );
                  }}
                />
              }
            />
            <Bar dataKey="actual" fill="var(--color-actual)" radius={[6, 6, 0, 0]} maxBarSize={40} isAnimationActive={!reduce}>
              {data.map((d) => {
                const tone = dayTone(d.actual, avg);
                return <Cell key={d.day} fill={tone ? `var(--${tone})` : undefined} />;
              })}
            </Bar>
            {avg !== null && (
              <ReferenceLine
                y={avg}
                stroke="var(--muted-foreground)"
                strokeDasharray="3 3"
                label={{ value: "promedio", position: "right", fill: "var(--muted-foreground)", fontSize: 11 }}
              />
            )}
            <Line
              dataKey="anterior"
              type="monotone"
              stroke="var(--ref)"
              strokeWidth={2.5}
              dot={{ r: 3, fill: "var(--ref)" }}
              connectNulls={false}
              isAnimationActive={!reduce}
            />
          </ComposedChart>
        </ChartContainer>
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-[2px] bg-up" />Día fuerte</li>
        <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-[2px] bg-down" />Día flojo</li>
        <li className="flex items-center gap-1.5"><span className="h-0.5 w-3.5 rounded bg-ref" />Semana pasada</li>
      </ul>
    </section>
  );
}
