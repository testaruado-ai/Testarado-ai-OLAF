import { CajaDueno } from "@/components/caja/caja-dueno";
import { CajaJefe } from "@/components/caja/caja-jefe";
import { defaultWeek } from "@/components/finanzas/cierre";
import { isoWeekday } from "@/components/finanzas/types";
import { LiveRefresh } from "@/components/inicio/live-refresh";
import { PageHeader } from "@/components/shell/page-header";
import { CATEGORIAS_OMISION, diaPorOmision, diasPermitidos, type Corte, type Gasto } from "@/lib/caja";
import { parseWeek, weekDays, weekStart } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

const NO_CARGA = "No se pudo cargar Caja. Intenta de nuevo.";

export default async function Page({ params, searchParams }: {
  params: Promise<{ restaurante: string }>;
  searchParams: Promise<{ semana?: string }>;
}) {
  const slug = (await params).restaurante;
  const { restaurant, membership, userId } = await requireModule(slug, "caja");
  const tz = restaurant.settings.timezone;

  const supabase = await createClient();
  const ahora = new Date().getTime();
  const hoy = diaPorOmision(ahora, tz);
  // Día laboral: el corte es a las 06:00, así que antes de esa hora aún cuenta el día anterior.
  const lunes = weekStart(new Date(ahora - 6 * 3.6e6), tz);

  if (membership.role === "dueno") {
    const closed = (d: string) => restaurant.settings.closed_weekdays.includes(isoWeekday(d));
    const semana = parseWeek((await searchParams).semana, defaultWeek(lunes, hoy, closed));
    const dias = weekDays(semana);
    const [cortes, gastos, miembros] = await Promise.all([
      supabase.from("cortes").select("*").eq("restaurant_id", restaurant.id).gte("day", dias[0]).lte("day", dias[6]),
      supabase.from("gastos").select("*").eq("restaurant_id", restaurant.id).gte("day", dias[0]).lte("day", dias[6]).order("day").order("created_at"),
      supabase.from("memberships").select("user_id, display_name, username").eq("restaurant_id", restaurant.id),
    ]);
    const nombres = Object.fromEntries((miembros.data ?? []).map((m) => [m.user_id, m.display_name || m.username || ""]));
    return (
      <>
        <PageHeader title="Caja" subtitle="Cortes por aprobar y gastos de la semana" />
        <LiveRefresh restaurantId={restaurant.id} tablas={["actividad"]} />
        {cortes.error || gastos.error ? (
          <p className="surface p-6 text-center text-muted-foreground">{NO_CARGA}</p>
        ) : (
          <CajaDueno
            slug={restaurant.slug}
            restaurantId={restaurant.id}
            restaurant={{ name: restaurant.name, brand: restaurant.brand }}
            hoy={hoy}
            timezone={tz}
            semana={semana}
            cortes={cortes.data as unknown as Corte[]}
            gastos={gastos.data as unknown as Gasto[]}
            nombres={nombres}
            categorias={restaurant.settings.gastos_categorias?.length ? restaurant.settings.gastos_categorias : CATEGORIAS_OMISION}
          />
        )}
      </>
    );
  }

  const [cortes, vales] = await Promise.all([
    supabase.from("cortes").select("*").eq("restaurant_id", restaurant.id).gte("day", diasPermitidos(hoy)[7]).order("day", { ascending: false }),
    supabase
      .from("gastos")
      .select("*")
      .eq("restaurant_id", restaurant.id)
      .eq("origen", "tarjeta")
      .eq("creado_por", userId)
      .gte("day", diasPermitidos(hoy)[7])
      .order("created_at", { ascending: false }),
  ]);

  return (
    <>
      <PageHeader title="Caja" subtitle="Corte del día y vales de tarjeta" />
      <LiveRefresh restaurantId={restaurant.id} tablas={["actividad"]} />
      {cortes.error || vales.error ? (
        <p className="surface p-6 text-center text-muted-foreground">{NO_CARGA}</p>
      ) : (
        <CajaJefe
          restaurantId={restaurant.id}
          hoy={hoy}
          timezone={tz}
          cortes={cortes.data as unknown as Corte[]}
          vales={vales.data as unknown as Gasto[]}
        />
      )}
    </>
  );
}
