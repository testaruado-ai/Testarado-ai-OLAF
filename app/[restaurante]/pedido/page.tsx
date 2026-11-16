import { PedidoBoard } from "@/components/pedido/pedido-board";
import { ITEM_SELECT, toItem, type Product } from "@/components/pedido/types";
import { PageHeader } from "@/components/shell/page-header";
import { dateEs } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

export default async function Page({ params }: { params: Promise<{ restaurante: string }> }) {
  const { restaurant, membership } = await requireModule((await params).restaurante, "pedido");
  const supabase = await createClient();

  const { data: order } = await supabase
    .from("orders")
    .select("id, week_start")
    .eq("restaurant_id", restaurant.id)
    .order("week_start", { ascending: false })
    .limit(1)
    .maybeSingle();

  const [{ data: rows }, { data: products }] = await Promise.all([
    order
      ? supabase.from("order_items").select(ITEM_SELECT).eq("order_id", order.id)
      : Promise.resolve({ data: [] }),
    supabase
      .from("products")
      .select("id, area, section, name, unit, sort")
      .eq("restaurant_id", restaurant.id)
      .eq("active", true),
  ]);

  return (
    <>
      <PageHeader title="Pedido" subtitle={order ? `Semana del ${dateEs(order.week_start)}` : "Sin pedido esta semana"} />
      {/* shortcut: sin ninguna orden no hay tablero ni subida de PDF; se crea la orden por otra via. */}
      {order && (
        <PedidoBoard
          key={order.id}
          restaurant={{ id: restaurant.id, name: restaurant.name }}
          orderId={order.id}
          orderWeek={order.week_start}
          timezone={restaurant.settings.timezone}
          role={membership.role}
          areas={membership.areas}
          initialItems={(rows ?? []).map(toItem)}
          initialProducts={(products ?? []) as Product[]}
        />
      )}
    </>
  );
}
