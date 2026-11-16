import { Usuarios } from "@/components/ajustes/usuarios";
import { FacturaCardButton } from "@/components/marca/factura-card-button";
import { SettingsForm } from "@/components/finanzas/settings-form";
import { PageHeader } from "@/components/shell/page-header";
import { asistenciaCfg } from "@/lib/reglas/asistencia";
import { MODULES } from "@/lib/modulos";
import { createClient } from "@/lib/supabase/server";
import { requireModule, type Role } from "@/lib/tenant";

export default async function Page({ params }: { params: Promise<{ restaurante: string }> }) {
  const { restaurant, userId } = await requireModule((await params).restaurante, "ajustes"); // solo dueno: si no, 404
  const { brand, settings } = restaurant;
  const supabase = await createClient();
  const [{ data: members }, { data: staff }] = await Promise.all([
    supabase.from("memberships").select("user_id, username, display_name, role, areas").eq("restaurant_id", restaurant.id),
    supabase.from("staff").select("id, name, area, user_id").eq("restaurant_id", restaurant.id).eq("active", true).order("name"),
  ]);
  const active = MODULES.filter((m) => restaurant.modules.includes(m.key));

  return (
    <>
      <PageHeader title="Ajustes" subtitle="Usuarios, propina y marca" />
      <div className="grid gap-6">
        <Usuarios
          restaurantId={restaurant.id}
          restaurantName={restaurant.name}
          meId={userId}
          members={(members ?? []).map((m) => ({ ...m, role: m.role as Role }))}
          staff={staff ?? []}
        />
        <SettingsForm restaurantId={restaurant.id} tipPct={settings.tip_pct} wineStep={settings.wine_rounding_step} asistencia={asistenciaCfg(settings)} />
        <section className="surface grid max-w-md gap-3 p-4">
          <h2 className="font-display text-xl">Marca</h2>
          <p className="text-sm">{restaurant.name}</p>
          <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
            {[
              ["Color principal", brand.primary],
              ["Color crema", brand.cream],
            ].map(([k, v]) => (
              <span key={k} className="flex items-center gap-2">
                <span className="size-6 rounded-md border border-border" style={{ background: v }} aria-hidden />
                {k} {v}
              </span>
            ))}
          </div>
          {(brand.logo_url || brand.isotype_url) && (
            <div className="flex items-center gap-6">
              {brand.logo_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={brand.logo_url} alt={`Logo de ${restaurant.name}`} className="h-10 w-auto max-w-40 object-contain" />
              )}
              {brand.isotype_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={brand.isotype_url} alt={`Isotipo de ${restaurant.name}`} className="h-10 w-auto max-w-16 object-contain" />
              )}
            </div>
          )}
          {brand.billing_email && (
            <div className="grid gap-2 border-t border-border pt-3">
              <h3 className="text-sm font-medium">Tarjeta de factura</h3>
              <p className="text-xs text-muted-foreground">
                Para imprimir y poner en las mesas: el QR abre un correo a {brand.billing_email}.
              </p>
              <FacturaCardButton restaurant={restaurant.name} brand={brand} />
            </div>
          )}
        </section>
        <section className="surface grid max-w-md gap-2 p-4">
          <h2 className="font-display text-xl">Módulos activos</h2>
          <ul className="flex flex-wrap gap-2">
            {active.map((m) => (
              <li key={m.key} className="rounded-full border border-border px-3 py-1 text-sm">{m.label}</li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
