import type { SupabaseClient } from "@supabase/supabase-js";
import type { Tenant } from "@/lib/tenant";
import type { Database } from "@/lib/supabase/types";

export type Ctx = { tenant: Tenant; db: SupabaseClient<Database>; hoy: string /* YYYY-MM-DD, día laboral */ };

export type Tipo = "tarea_extra" | "aviso_area" | "turno" | "semana" | "faltante" | "pedido" | "proveedor" | "vino" | "nota";

export type Propuesta = { tipo: Tipo; texto: string; datos: Record<string, unknown>; detalle?: string[] };

export type Resultado = { ok: true; propuesta: Propuesta } | { ok: false; mensaje: string; opciones?: string[] };

export interface Accion {
  tipo: Tipo;
  descripcion: string;
  schema: Record<string, unknown>;
  proponer(ctx: Ctx, input: unknown): Promise<Resultado>;
  ejecutar(ctx: Ctx, datos: unknown): Promise<{ ok: boolean }>;
}
