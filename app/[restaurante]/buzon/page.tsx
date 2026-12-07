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
  const hoy = todayIso(new Date(), restaurant.settings.timezone);
  // Más nueva primero; en la misma semana, la nómina antes que la propina.
  const recibos = await conFirmas(supabase, (data ?? []).flatMap((r) => fromMisRecibos(r, open, rest, hoy)).sort((a, b) => b.week.localeCompare(a.week) || (a.tipo === b.tipo ? 0 : a.tipo === "nomina" ? -1 : 1)));
  const { razon_social, rfc } = restaurant.settings;

  return (
    <>
      <PageHeader title="Mi nómina" subtitle="Tus recibos de pago" />
      {error ? (
        <p className="surface p-6 text-center text-muted-foreground">No se pudieron cargar tus recibos. Intenta de nuevo.</p>
      ) : (
        <Buzon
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
