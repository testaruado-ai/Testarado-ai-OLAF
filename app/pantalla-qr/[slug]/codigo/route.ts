import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { PANTALLA, permisoValido } from "@/lib/kiosco";
import type { Database } from "@/lib/supabase/types";

// La pantalla del QR (sin sesión) pide aquí el código de 2 minutos. El permiso viaja en una galleta httpOnly:
// la página nunca lo ve.
export const dynamic = "force-dynamic";

export async function GET() {
  const permiso = (await cookies()).get(PANTALLA)?.value;
  const sinCache = { "Cache-Control": "no-store" };
  if (!permisoValido(permiso)) return Response.json({ error: "Pantalla no válida" }, { status: 401, headers: sinCache });
  const anonimo = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await anonimo.rpc("qr_de_pantalla", { p_token: permiso });
  const fila = data?.[0];
  // 401 solo si la base dice que el permiso no sirve (P0001); otra falla es pasajera y la pantalla reintenta.
  if (error && error.code !== "P0001") return Response.json({ error: "Intenta de nuevo" }, { status: 503, headers: sinCache });
  if (!fila) return Response.json({ error: "Pantalla no válida" }, { status: 401, headers: sinCache });
  return Response.json(fila, { headers: sinCache });
}
