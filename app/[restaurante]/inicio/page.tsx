import { Banknote, HandCoins, PackageCheck, PackageX, TriangleAlert, Users } from "lucide-react";
import { BarAlertsTable } from "@/components/inicio/bar-alerts-table";
import { KpiCard } from "@/components/inicio/kpi-card";
import { MiniBars } from "@/components/inicio/mini-bars";
import { LoUltimo } from "@/components/inicio/lo-ultimo";
import { LiveRefresh } from "@/components/inicio/live-refresh";
import { OrderProgressTable } from "@/components/inicio/order-progress-table";
import { Ring } from "@/components/inicio/ring";
import { SalesChartLazy } from "@/components/inicio/sales-chart-lazy";
import { SalesTable } from "@/components/inicio/sales-table";
import { PageHeader } from "@/components/shell/page-header";
import { limitesDia, type Evento } from "@/lib/actividad";
import { visibleModules } from "@/lib/modulos";
import { getPanel } from "@/lib/panel";
import { cardFee, tipPool } from "@/lib/reglas/propinas";
import { diaLaboral } from "@/lib/reglas/asistencia";
import { pctChange, weekDays } from "@/lib/reglas/semana";
import { dayIncome, dayTone, saleAverage } from "@/lib/reglas/ventas";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

const dayMonth = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", timeZone: "UTC" });

/** "Semana del 9 al 15 de noviembre" (o "del 30 de noviembre al 6 de diciembre"). */
function weekLabel(monday: string) {
  const [a, b] = [monday, weekDays(monday)[6]].map((d) => new Date(`${d}T00:00:00Z`));
  const from = a.getUTCMonth() === b.getUTCMonth() ? String(a.getUTCDate()) : dayMonth.format(a);
  return `Semana del ${from} al ${dayMonth.format(b)}`;
}

const delta = (now: number | null, before: number | null) => (now === null || before === null ? null : pctChange(now, before));

export default async function Page({ params }: { params: Promise<{ restaurante: string }> }) {
  const tenant = await requireModule((await params).restaurante, "inicio");
  const { restaurant, membership } = tenant;
  const owner = membership.role === "dueno";
  // Cada tarjeta sale solo si su sección le toca (rol, áreas, módulos del restaurante y las que eligió el dueño): sus ligas no dan 404.
  const ve = new Set(visibleModules(restaurant, membership.role, membership.areas, membership.modulos).map((m) => m.key));
  const barra = ve.has("barra");
  const icon = { strokeWidth: 1.75, "aria-hidden": true } as const;
  // "Lo último": quien ve Actividad (dueño y jefes); la RLS ya filtra lo que ve cada jefe. Va en paralelo con el panel.
  const cargarUltimo = async (): Promise<{ eventos: Evento[]; nombres: Record<string, string> } | null> => {
    if (!ve.has("actividad")) return null;
    const supabase = await createClient();
    const [desde, hasta] = limitesDia(diaLaboral(new Date().getTime(), restaurant.settings.timezone), restaurant.settings.timezone);
    const [{ data: rows }, { data: miembros }] = await Promise.all([
      supabase.from("actividad").select("id, at, actor, area, tipo, objeto, detalle").eq("restaurant_id", restaurant.id).gte("at", desde).lt("at", hasta).order("at", { ascending: false }).limit(60),
      supabase.rpc("nombres_equipo", { rid: restaurant.id }),
    ]);
    return {
      eventos: (rows ?? []) as Evento[],
      nombres: Object.fromEntries((miembros ?? []).map((m) => [m.user_id, m.nombre])),
    };
  };
  const [p, ultimo] = await Promise.all([getPanel(tenant), cargarUltimo()]);
  // Un pedido sin renglones se trata como "sin pedido".
  const pedido = p.pedido && p.pedido.total > 0 ? p.pedido : null;
  const actual = p.ventaDiaria?.map((d) => d.actual) ?? [];
  const avg = saleAverage(actual);

  return (
    <>
      <LiveRefresh restaurantId={restaurant.id} />
      <PageHeader title="Inicio" subtitle={weekLabel(p.semana)} />
      <div className="grid gap-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {owner && (
            <>
              <KpiCard
                label="Venta de la semana"
                value={p.venta} format="money" deltaPct={delta(p.venta, p.ventaPrev)}
                spark={<MiniBars values={actual} tones={actual.map((a) => dayTone(a, avg))} />}
                icon={<Banknote {...icon} />}
              />
              <KpiCard
                label="Propinas a repartir"
                value={p.propinas} format="money" deltaPct={delta(p.propinas, p.propinasPrev)}
                spark={<MiniBars values={(p.ventaSemana ?? []).map((d) => tipPool(dayIncome(d), restaurant.settings.tip_pct, cardFee(restaurant.settings)))} />}
                icon={<HandCoins {...icon} />}
              />
              <KpiCard
                label="Nómina hasta hoy"
                value={p.nomina}
                format="money"
                deltaPct={delta(p.nomina, p.nominaPrev)}
                invert
                ring={p.nominaPctVenta === null ? undefined : <Ring pct={p.nominaPctVenta} tone="ref" caption="de la venta" />}
                icon={<Users {...icon} />}
              />
            </>
          )}
          {ve.has("pedido") && (
            <KpiCard
              label="Pedido recibido"
              value={pedido ? pedido.recibido : null}
              format="num"
              hint={pedido ? `de ${pedido.total} renglones` : "Sin pedido esta semana"}
              ring={pedido ? <Ring pct={pedido.pct} tone="up" caption="recibido" /> : undefined}
              icon={<PackageCheck {...icon} />}
            />
          )}
          {ve.has("faltantes") && (
            <KpiCard
              label="Faltantes por aprobar"
              value={p.faltantesPorAprobar}
              format="num"
              hint={membership.role === "personal" ? "capturados por ti" : "capturados, sin aprobar"}
              icon={<PackageX {...icon} />}
            />
          )}
          {barra && (
            <KpiCard
              label="Alertas de barra"
              value={p.alertasTotal}
              format="num"
              hint="bajo mínimo"
              ring={p.alertasContados > 0 ? <Ring pct={(p.alertasTotal / p.alertasContados) * 100} tone="down" caption={`de ${p.alertasContados} contados`} /> : undefined}
              icon={<TriangleAlert {...icon} />}
            />
          )}
        </div>
        {p.ventaDiaria && <SalesChartLazy data={p.ventaDiaria} />}
        <div className="grid gap-5 lg:grid-cols-2">
          {ve.has("pedido") && <OrderProgressTable rows={p.pedidoPorArea} semana={p.pedidoSemana} />}
          {barra && <BarAlertsTable rows={p.alertasBarra} total={p.alertasTotal} slug={restaurant.slug} />}
        </div>
        {ultimo && <LoUltimo {...ultimo} slug={restaurant.slug} timezone={restaurant.settings.timezone} />}
        {p.ventaSemana && <SalesTable rows={p.ventaSemana} closedWeekdays={restaurant.settings.closed_weekdays} slug={restaurant.slug} />}
      </div>
    </>
  );
}
