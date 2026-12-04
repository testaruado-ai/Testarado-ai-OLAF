import { BarBoard } from "@/components/barra/bar-board";
import type { BarProduct } from "@/components/barra/board";
import { seccionesBarra } from "@/components/barra/producto";
import { FacturaLicor } from "@/components/barra/factura-licor";
import { AgregarProducto } from "@/components/barra/producto-dialog";
import { PageHeader } from "@/components/shell/page-header";
import { diaPorOmision, diasPermitidos, type Gasto } from "@/lib/caja";
import type { OrderStatus } from "@/lib/reglas/pedido";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

export default async function Page({ params }: { params: Promise<{ restaurante: string }> }) {
  const { restaurant, membership, userId } = await requireModule((await params).restaurante, "barra");
  const supabase = await createClient();
  const canEdit = membership.role === "dueno" || (membership.role === "jefe" && membership.areas.includes("barra"));
  const hoy = diaPorOmision(new Date().getTime(), restaurant.settings.timezone);

  const [{ data: products }, { data: counts }, { data: order }, facturas] = await Promise.all([
    supabase
      .from("products")
      .select("id, section, name, unit, purchase_unit, units_per_purchase, min_qty, max_qty, sort")
      .eq("restaurant_id", restaurant.id)
      .eq("area", "barra")
      .eq("active", true)
      .order("sort"),
    supabase
      .from("inventory_counts")
      .select("product_id, bottles, points, counted_on, products!inner(area)")
      .eq("restaurant_id", restaurant.id)
      .eq("products.area", "barra")
      .order("counted_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1000),
    // Pedido mas reciente (el mismo que usa "Agregar sugeridos") con sus productos.
    supabase.from("orders").select("id, order_items(product_id, status)").eq("restaurant_id", restaurant.id).order("week_start", { ascending: false }).limit(1).maybeSingle(),
    // Facturas de licor que subió esta persona en los últimos días (para verlas y quitar la de hoy si se equivocó).
    canEdit
      ? supabase.from("gastos").select("*").eq("restaurant_id", restaurant.id).eq("origen", "factura").eq("creado_por", userId)
          .gte("day", diasPermitidos(hoy)[7]).order("created_at", { ascending: false })
      : null,
  ]);

  // Ordenado de mas nuevo a mas viejo: el primero de cada producto es la existencia actual.
  const latest = new Map<string, { count: { bottles: number; points: number }; counted_on: string }>();
  for (const c of counts ?? [])
    if (!latest.has(c.product_id)) latest.set(c.product_id, { count: { bottles: Number(c.bottles), points: Number(c.points) }, counted_on: c.counted_on });

  const rows: BarProduct[] = (products ?? []).map((p) => ({
    ...p,
    section: p.section ?? "Otros",
    min_qty: p.min_qty === null ? null : Number(p.min_qty),
    max_qty: p.max_qty === null ? null : Number(p.max_qty),
    units_per_purchase: Number(p.units_per_purchase),
    count: latest.get(p.id)?.count ?? null,
    counted_on: latest.get(p.id)?.counted_on ?? null,
  }));

  const inOrder = (order?.order_items ?? []).map((i): [string, OrderStatus] => [i.product_id, i.status as OrderStatus]);

  return (
    <>
      <PageHeader title="Barra" subtitle="Conteo semanal, alertas y sugerido"
        actions={canEdit && (
          <>
            <FacturaLicor restaurantId={restaurant.id} hoy={hoy} timezone={restaurant.settings.timezone} recientes={(facturas?.data ?? []) as unknown as Gasto[]} />
            <AgregarProducto restaurantId={restaurant.id} sections={seccionesBarra(rows)} names={rows.map((r) => r.name)} nextSort={Math.max(0, ...rows.map((r) => r.sort)) + 1} />
          </>
        )}
      />
      <BarBoard restaurantId={restaurant.id} userId={userId} timezone={restaurant.settings.timezone} canEdit={canEdit} products={rows} inOrder={inOrder} />
    </>
  );
}
