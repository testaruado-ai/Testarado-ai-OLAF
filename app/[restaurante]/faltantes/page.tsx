import { ShortageList } from "@/components/faltantes/shortage-list";
import { AREAS, SHORTAGE_SELECT, toShortage, type Area, type CatalogProduct } from "@/components/faltantes/types";
import { PageHeader } from "@/components/shell/page-header";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

export default async function Page({ params }: { params: Promise<{ restaurante: string }> }) {
  const { restaurant, membership, userId } = await requireModule((await params).restaurante, "faltantes");
  const supabase = await createClient();
  const role = membership.role as "dueno" | "jefe" | "personal";
  const areas = AREAS.map((a) => a.key).filter((a) => role === "dueno" || membership.areas.includes(a));

  const [{ data: rows }, { data: products }, { data: members }] = await Promise.all([
    supabase.from("shortages").select(SHORTAGE_SELECT).eq("restaurant_id", restaurant.id).order("created_at", { ascending: false }).limit(300),
    supabase.from("products").select("id, area, name").eq("restaurant_id", restaurant.id).eq("active", true).order("name"),
    // RLS: el dueño lee todas las membresías; el resto solo la propia.
    supabase.from("memberships").select("user_id, display_name").eq("restaurant_id", restaurant.id),
  ]);

  return (
    <>
      <PageHeader title="Faltantes" subtitle="Lo que se acabó, aprobado por el jefe de área" />
      <ShortageList
        restaurantId={restaurant.id}
        userId={userId}
        role={role}
        areas={areas as Area[]}
        initial={(rows ?? []).map(toShortage)}
        catalog={(products ?? []) as CatalogProduct[]}
        names={Object.fromEntries((members ?? []).filter((m) => m.display_name).map((m) => [m.user_id, m.display_name as string]))}
      />
    </>
  );
}
