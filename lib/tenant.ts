import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { Database, Tables } from "@/lib/supabase/types";
import { visibleModules } from "@/lib/modulos";
import type { AsistenciaCfg } from "@/lib/reglas/asistencia";

export type Role = "dueno" | "jefe" | "personal";
// address/phone/email: membrete de los documentos. isotype_url y billing_email: tarjeta de factura. icon_url: icono cuadrado de pestaña y pantalla de inicio.
export type Brand = {
  primary: string;
  cream: string;
  logo_url: string | null;
  address?: string;
  phone?: string;
  email?: string;
  isotype_url?: string;
  icon_url?: string;
  billing_email?: string;
};
export type Settings = {
  tip_pct: number;
  wine_rounding_step: number;
  timezone: string;
  week_start: string;
  closed_weekdays: number[];
  falta_descanso?: boolean;
  /** Comisión de la terminal sobre el ingreso, en fracción (0.0249 = 2.49 %); se quita antes de sacar la bolsa de propina. */
  card_fee_pct?: number;
  gastos_categorias?: string[];
  demo?: boolean;
  asistencia?: Partial<AsistenciaCfg>;
  sin_asistente?: string[]; // user_id sin burbuja del asistente ni avisos (Soporte; trigger de 0042)
  razon_social?: string; // de la constancia fiscal: salen en el recibo de nómina
  rfc?: string;
};
export type Restaurant = Omit<Tables<"restaurants">, "brand" | "settings"> & { brand: Brand; settings: Settings };
export type Membership = Omit<Tables<"memberships">, "role"> & { role: Role };
export type Tenant = { restaurant: Restaurant; membership: Membership; userId: string };

/** Restaurante de la URL y membresia del usuario. Sin sesion: /login. No es miembro: 404. */
export const getTenant = cache(async (slug: string): Promise<Tenant> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) redirect("/login");

  // RLS: solo regresa restaurantes de los que el usuario es miembro.
  const { data: row } = await supabase
    .from("memberships")
    .select("*, restaurants!inner(*)")
    .eq("user_id", userId)
    .eq("restaurants.slug", slug)
    .maybeSingle();
  if (!row) notFound();

  const { restaurants, ...membership } = row;
  return {
    restaurant: restaurants as unknown as Restaurant,
    membership: membership as Membership,
    userId,
  };
});

/** getTenant + 404 si el rol, sus areas, sus secciones elegidas o el restaurante no tienen ese modulo. */
export async function requireModule(slug: string, key: string): Promise<Tenant> {
  const tenant = await getTenant(slug);
  const { role, areas, modulos } = tenant.membership;
  const ok = visibleModules(tenant.restaurant, role, areas, modulos).some((m) => m.key === key);
  if (!ok) notFound();
  return tenant;
}

/** Slug del primer restaurante del usuario, o null si no tiene. */
export async function firstSlug(supabase: SupabaseClient<Database>, userId: string): Promise<string | null> {
  const { data } = await supabase
    .from("memberships")
    .select("restaurants(slug)")
    .eq("user_id", userId)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  return data?.restaurants?.slug ?? null;
}
