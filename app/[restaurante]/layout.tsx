import type { Metadata } from "next";
import { AppSidebar, RestaurantMark, UserMenu } from "@/components/shell/app-sidebar";
import { Asistente } from "@/components/shell/asistente";
import { Campana } from "@/components/shell/campana";
import { BottomNav } from "@/components/shell/bottom-nav";
import { DemoBadge } from "@/components/shell/demo-badge";
import { PacksStrip } from "@/components/shell/packs-strip";
import { PageTransition } from "@/components/shell/page-transition";
import { EnviarPendientes } from "@/components/asistencia/enviar-pendientes";
import { GuardiaQr } from "@/components/shell/guardia-qr";
import { RegistrarSw } from "@/components/shell/registrar-sw";
import { VersionNueva } from "@/components/shell/version-nueva";
import { SidebarProvider } from "@/components/ui/sidebar";
import { todayIso } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/server";
import { getTenant } from "@/lib/tenant";
import { versionServidor } from "@/lib/version";

// El color viene de la base: solo se acepta hex para no inyectar CSS.
const hex = (v: unknown, fallback: string) =>
  typeof v === "string" && /^#[0-9a-f]{3,8}$/i.test(v) ? v : fallback;

// Ícono del restaurante en pestaña e iPhone; sin icon_url quedan los del root.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ restaurante: string }>;
}): Promise<Metadata> {
  const { restaurante } = await params;
  const { restaurant } = await getTenant(restaurante);
  const icon = restaurant.brand.icon_url;
  return icon ? { icons: { icon, apple: icon } } : {};
}

export default async function RestauranteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ restaurante: string }>;
}) {
  const { restaurante } = await params;
  const { restaurant, membership, userId } = await getTenant(restaurante);
  const { brand, settings } = restaurant;
  const day = todayIso(new Date(), settings.timezone);

  const supabase = await createClient();
  // Todo en paralelo: el layout se vuelve a armar en cada router.refresh() (cambios en vivo).
  const [{ data: packs }, recibos, { data: avisos }, { count: sinLeer }, cortes] = await Promise.all([
    supabase.from("packs").select("service, people, reservations, updated_at, lista").eq("restaurant_id", restaurant.id).eq("day", day),
    // Solo jefe y personal tienen "Mi nomina"; al dueno no se le consulta nada.
    membership.role !== "dueno" && restaurant.modules.includes("buzon") ? supabase.rpc("mis_recibos") : null,
    // RLS deja ver solo los avisos del propio usuario.
    supabase.from("notificaciones").select("id, titulo, cuerpo, url, created_at, read_at").eq("restaurant_id", restaurant.id).is("borrada_at", null).order("created_at", { ascending: false }).limit(20),
    supabase.from("notificaciones").select("id", { count: "exact", head: true }).eq("restaurant_id", restaurant.id).is("read_at", null).is("borrada_at", null),
    // Solo el dueño aprueba cortes: a los demás no se les consulta nada.
    membership.role === "dueno" && restaurant.modules.includes("caja") ? supabase.from("cortes").select("id", { count: "exact", head: true }).eq("restaurant_id", restaurant.id).eq("estado", "pendiente") : null,
  ]);
  // Dos recibos por semana: la nómina sin firma, y la propina ya pagada (mayor que 0) sin firma.
  const porFirmar = (recibos?.data ?? []).reduce((n, r) => n + (r.signed_at ? 0 : 1) + (r.propina_pagada && Number(r.propina) > 0 && !r.propina_signed_at ? 1 : 0), 0);
  const cortesPorAprobar = cortes?.count ?? 0;
  const badges = { buzon: porFirmar, caja: cortesPorAprobar };
  const campana = <Campana restaurantId={restaurant.id} initial={avisos ?? []} unread={sinLeer ?? 0} slug={restaurante} />;

  const demo = settings.demo === true;
  // El asistente resume Actividad: solo el dueño, si el restaurante tiene ese módulo y la cuenta no está en sin_asistente (Soporte).
  const asistente = membership.role === "dueno" && restaurant.modules.includes("actividad") && !(settings.sin_asistente ?? []).includes(userId);

  return (
    <SidebarProvider>
      <GuardiaQr />
      <RegistrarSw />
      {membership.role !== "dueno" && restaurant.modules.includes("asistencia") && (
        <EnviarPendientes restaurantId={restaurant.id} slug={restaurante} timezone={settings.timezone} />
      )}
      <VersionNueva actual={versionServidor()} />
      {/* En :root para que los tokens derivados (color-mix) y los portales (dialogos, menus) usen la marca. */}
      <style>{`:root{--brand:${hex(brand.primary, "#504A2C")};--cream:${hex(brand.cream, "#E5E1D8")}}`}</style>
      <AppSidebar restaurant={restaurant} membership={membership} badges={badges} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-col gap-3 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] lg:flex-row lg:items-center lg:justify-between md:px-6 md:pt-6">
          <div className="flex items-center justify-between gap-3 md:hidden">
            <RestaurantMark restaurant={restaurant} />
            <div className="flex items-center gap-1.5">
              {demo && <DemoBadge />}
              {campana}
              <UserMenu membership={membership} compact />
            </div>
          </div>
          <PacksStrip
            restaurantId={restaurant.id}
            userId={userId}
            slug={restaurante}
            restaurant={{ name: restaurant.name, brand }}
            day={day}
            timezone={settings.timezone}
            canEdit={membership.role !== "personal"}
            initial={packs ?? []}
          />
          <div className="hidden items-center gap-2 self-start md:flex lg:self-auto">
            {demo && <DemoBadge />}
            {campana}
          </div>
        </header>
        {/* Al dueño le sobra espacio abajo para que la burbuja del asistente no tape lo último de la página. */}
        <main className={`flex-1 px-4 pt-6 md:px-6 md:pt-8 ${asistente ? "pb-[calc(9.5rem+env(safe-area-inset-bottom))] md:pb-24" : "pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-10"}`}>
          <PageTransition>{children}</PageTransition>
        </main>
      </div>
      <BottomNav restaurant={restaurant} role={membership.role} areas={membership.areas} modulos={membership.modulos} badges={badges} />
      {asistente && <Asistente slug={restaurante} restaurante={restaurant.name} timezone={settings.timezone} nombre={membership.display_name} cerrados={settings.closed_weekdays} cortesPorAprobar={cortesPorAprobar} />}
    </SidebarProvider>
  );
}
