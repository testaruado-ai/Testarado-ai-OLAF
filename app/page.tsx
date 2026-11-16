import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { firstSlug } from "@/lib/tenant";

export default async function Home() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const slug = data?.claims ? await firstSlug(supabase, data.claims.sub) : null;
  redirect(slug ? `/${slug}/inicio` : "/login");
}
