import { ListChecks, ShoppingCart, Sparkles, TrendingUp, Users, Wallet, Wine, type LucideIcon } from "lucide-react";

export type PreguntaId =
  | "revisar" | "venta" | "equipo_hoy" | "equipo_manana" | "compras" | "barra" | "vinos" | "caja" | "pagos" | "tareas"
  | "resumen_hoy" | "resumen_ayer" | "resumen_semana";

export type Respuesta = { lineas: string[]; vacio?: string; link: { href: string; label: string } };

export const TEMAS: { id: string; label: string; icon: LucideIcon; preguntas: { id: PreguntaId; label: string }[] }[] = [
  { id: "resumenes", label: "Resúmenes", icon: Sparkles, preguntas: [
    { id: "resumen_hoy", label: "Resumen de hoy" }, { id: "resumen_ayer", label: "Resumen de ayer" }, { id: "resumen_semana", label: "Resumen de la semana" } ] },
  { id: "venta", label: "Venta", icon: TrendingUp, preguntas: [{ id: "venta", label: "¿Cómo va la venta?" }] },
  { id: "equipo", label: "Equipo", icon: Users, preguntas: [
    { id: "equipo_hoy", label: "¿Quién vino hoy?" }, { id: "equipo_manana", label: "¿Quién trabaja mañana?" } ] },
  { id: "compras", label: "Compras", icon: ShoppingCart, preguntas: [{ id: "compras", label: "¿Qué falta comprar?" }] },
  { id: "barra_vinos", label: "Barra y vinos", icon: Wine, preguntas: [
    { id: "barra", label: "¿Qué se acaba en barra?" }, { id: "vinos", label: "¿Qué vinos no han llegado?" } ] },
  { id: "caja_pagos", label: "Caja y pagos", icon: Wallet, preguntas: [
    { id: "caja", label: "¿Cómo va la caja?" }, { id: "pagos", label: "¿Cuánto pago esta semana?" } ] },
  { id: "tareas", label: "Tareas", icon: ListChecks, preguntas: [{ id: "tareas", label: "¿Qué tareas faltan?" }] },
];

/** Ids que el chat puede pedir: los de los temas más "¿Qué reviso hoy?". */
export const PREGUNTAS: readonly PreguntaId[] = ["revisar", ...TEMAS.flatMap((t) => t.preguntas.map((p) => p.id))];
