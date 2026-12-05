import { Usuarios } from "@/components/ajustes/usuarios";
import { FacturaCardButton } from "@/components/marca/factura-card-button";
import { AsistenciaForm, FiscalForm, GastosForm, PropinaForm } from "@/components/finanzas/settings-form";
import { PageHeader } from "@/components/shell/page-header";
import { CATEGORIAS_OMISION } from "@/lib/caja";
import { cardFee } from "@/lib/reglas/propinas";
import { asistenciaCfg } from "@/lib/reglas/asistencia";
import { createClient } from "@/lib/supabase/server";
import { requireModule, type Role } from "@/lib/tenant";

export default async function Page({ params }: { params: Promise<{ restaurante: string }> }) {
  const { restaurant, userId } = await requireModule((await params).restaurante, "ajustes"); // solo dueno: si no, 404
  const { brand, settings } = restaurant;
  const supabase = await createClient();
  const [{ data: members }, { data: staff }] = await Promise.all([
    supabase.from("memberships").select("user_id, username, display_name, role, areas, modulos").eq("restaurant_id", restaurant.id),
    supabase.from("staff").select("id, name, apellido_paterno, apellido_materno, area, user_id, ine_frente, ine_vuelta").eq("restaurant_id", restaurant.id).eq("active", true).order("name"),
  ]);

  // Escritorio: Usuarios a la izquierda; Propina y Tarjeta de factura a la derecha; Asistencia abajo a lo ancho.
  return (
    <>
      <PageHeader title="Ajustes" subtitle="Usuarios, propina, asistencia y tarjeta de factura" />
      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        <div className="lg:col-span-2">
          <Usuarios
            restaurantId={restaurant.id}
            restaurantName={restaurant.name}
            modules={restaurant.modules}
            meId={userId}
            members={(members ?? []).map((m) => ({ ...m, role: m.role as Role }))}
            staff={staff ?? []}
            soporte={settings.sin_asistente ?? []}
          />
        </div>
        <div className="grid gap-6">
          <PropinaForm
            restaurantId={restaurant.id} tipPct={settings.tip_pct} cardFeePct={cardFee(settings)} wineStep={settings.wine_rounding_step}
            faltaDescanso={settings.falta_descanso ?? false}
            openDays={7 - settings.closed_weekdays.length}
          />
          <FiscalForm restaurantId={restaurant.id} razonSocial={settings.razon_social} rfc={settings.rfc} />
          <GastosForm restaurantId={restaurant.id} categorias={settings.gastos_categorias?.length ? settings.gastos_categorias : CATEGORIAS_OMISION} />
          {brand.billing_email && (
            <section className="surface grid gap-3 p-4">
              <h2 className="font-display text-xl">Tarjeta de factura</h2>
              <p className="text-sm text-muted-foreground">
                Para imprimir y poner en las mesas: el QR abre un correo a {brand.billing_email}.
              </p>
              <FacturaCardButton restaurant={restaurant.name} brand={brand} />
            </section>
          )}
        </div>
        <AsistenciaForm className="lg:col-span-3" restaurantId={restaurant.id} slug={restaurant.slug} asistencia={asistenciaCfg(settings)} closedWeekdays={settings.closed_weekdays} />
      </div>
    </>
  );
}
