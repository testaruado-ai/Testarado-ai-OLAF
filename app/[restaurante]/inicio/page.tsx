import { Banknote, HandCoins, PackageCheck, PackageX, TriangleAlert, Users } from "lucide-react";
import { BarAlertsTable } from "@/components/inicio/bar-alerts-table";
import { KpiCard } from "@/components/inicio/kpi-card";
import { MiniBars } from "@/components/inicio/mini-bars";
import { LiveRefresh } from "@/components/inicio/live-refresh";
import { OrderProgressTable } from "@/components/inicio/order-progress-table";
import { Ring } from "@/components/inicio/ring";
import { SalesChart } from "@/components/inicio/sales-chart";
import { SalesTable } from "@/components/inicio/sales-table";
import { PageHeader } from "@/components/shell/page-header";
import { getPanel } from "@/lib/panel";
import { tipPool } from "@/lib/reglas/propinas";
import { pctChange, weekDays } from "@/lib/reglas/semana";
import { dayTone, saleAverage } from "@/lib/reglas/ventas";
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
  const p = await getPanel(tenant);
  // Un pedido sin renglones se trata como "sin pedido".
  const pedido = p.pedido && p.pedido.total > 0 ? p.pedido : null;
  const owner = membership.role === "dueno";
  const barra = owner || membership.areas.includes("barra");
  const icon = { strokeWidth: 1.75, "aria-hidden": true } as const;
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
                spark={<MiniBars values={actual.map((a) => tipPool(a, restaurant.settings.tip_pct))} />}
                icon={<HandCoins {...icon} />}
              />
              <KpiCard
                label="Nómina estimada"
                value={p.nomina}
                format="money"
                deltaPct={delta(p.nomina, p.nominaPrev)}
                invert
                ring={p.nominaPctVenta === null ? undefined : <Ring pct={p.nominaPctVenta} tone="ref" caption="de la venta" />}
                icon={<Users {...icon} />}
              />
            </>
          )}
          <KpiCard
            label="Pedido recibido"
            value={pedido ? pedido.recibido : null}
            format="num"
            hint={pedido ? `de ${pedido.total} renglones` : "Sin pedido esta semana"}
            ring={pedido ? <Ring pct={pedido.pct} tone="up" caption="recibido" /> : undefined}
            icon={<PackageCheck {...icon} />}
          />
          <KpiCard
            label="Faltantes por aprobar"
            value={p.faltantesPorAprobar}
            format="num"
            hint={membership.role === "personal" ? "capturados por ti" : "capturados, sin aprobar"}
            icon={<PackageX {...icon} />}
          />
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
        {p.ventaDiaria && <SalesChart data={p.ventaDiaria} />}
        <div className="grid gap-5 lg:grid-cols-2">
          <OrderProgressTable rows={p.pedidoPorArea} semana={p.pedidoSemana} />
          {barra && <BarAlertsTable rows={p.alertasBarra} total={p.alertasTotal} slug={restaurant.slug} />}
        </div>
        {p.ventaSemana && <SalesTable rows={p.ventaSemana} closedWeekdays={restaurant.settings.closed_weekdays} slug={restaurant.slug} />}
      </div>
    </>
  );
}
