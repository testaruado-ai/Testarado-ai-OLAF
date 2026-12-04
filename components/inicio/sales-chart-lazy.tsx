"use client";

import dynamic from "next/dynamic";

// La gráfica (recharts, ~110 KB) solo la ve el dueño: así no baja en el Inicio de jefes y personal.
// Con SSR: el dueño la recibe ya pintada en el HTML, igual que antes.
export const SalesChartLazy = dynamic(() => import("./sales-chart").then((m) => m.SalesChart));
