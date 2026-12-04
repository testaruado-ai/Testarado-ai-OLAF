import { Buzon } from "@/components/buzon/buzon";
import { conFirmas, fromMisRecibos } from "@/components/finanzas/recibo";
import { isoWeekday } from "@/components/finanzas/types";
import { restFraction } from "@/lib/reglas/nomina";
import { todayIso } from "@/lib/reglas/semana";
import { PageHeader } from "@/components/shell/page-header";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

export default async function Page({ params }: { params: Promise<{ restaurante: string }> }) {
  const { restaurant, userId } = await requireModule((await params).restaurante, "buzon");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("mis_recibos");
  const open = (d: string) => !restaurant.settings.closed_weekdays.includes(isoWeekday(d));
  const rest = restFraction(restaurant.settings);
  const recibos = await conFirmas(supabase, (data ?? []).map((r) => fromMisRecibos(r, open, rest, todayIso(new Date(), restaurant.settings.timezone))).sort((a, b) => b.week.localeCompare(a.week)));
  const { razon_social, rfc } = restaurant.settings;

  return (
    <>
      <PageHeader title="Mi nómina" subtitle="Tus recibos de pago" />
      {error ? (
        <p className="surface p-6 text-center text-muted-foreground">No se pudieron cargar tus recibos. Intenta de nuevo.</p>
      ) : (
        <Buzon
          key={recibos.map((r) => r.id + r.propinaPagada).join()}
          recibos={recibos}
          restaurantId={restaurant.id}
          userId={userId}
          restaurantName={restaurant.name}
          brand={restaurant.brand}
          fiscal={{ razon_social, rfc }}
        />
      )}
    </>
  );
}
