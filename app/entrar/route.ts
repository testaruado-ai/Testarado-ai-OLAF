import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { firstSlug } from "@/lib/tenant";

/**
 * A dónde va quien abre la app: a su restaurante o al login. La pantalla de arranque ("/") manda aquí.
 * Sin sesión ni siquiera llega: el proxy lo manda antes a /login.
 */
export async function GET() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const slug = data?.claims ? await firstSlug(supabase, data.claims.sub) : null;
  redirect(slug ? `/${slug}/inicio` : "/login");
}
