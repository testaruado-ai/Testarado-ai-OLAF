import { PedidoBoard } from "@/components/pedido/pedido-board";
import { ITEM_SELECT, toItem, type Product, type Supplier } from "@/components/pedido/types";
import { PageHeader } from "@/components/shell/page-header";
import { dateEs } from "@/lib/format";
import { HIST_WEEKS, type HistRow } from "@/lib/reglas/pedido";
import { pickWeek, shiftWeek, weekStart } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ restaurante: string }>;
  searchParams: Promise<{ semana?: string }>;
}) {
  const { restaurant, membership } = await requireModule((await params).restaurante, "pedido");
  const supabase = await createClient();

  // Domingo = pedido de la semana que empieza: sumar un dia lo pasa al lunes siguiente; de lunes a sabado no cambia nada.
  const openWeek = weekStart(new Date(new Date().getTime() + 86_400_000), restaurant.settings.timezone);
  const week = pickWeek((await searchParams).semana, openWeek);
  const wantsHistory = membership.role === "dueno" || membership.role === "jefe";

  const orderOf = (w: string) => supabase.from("orders").select("id").eq("restaurant_id", restaurant.id).eq("week_start", w).maybeSingle();

  // Una consulta por semana: una sola pasaria el tope de 1000 filas de Supabase y perderia filas sin avisar.
  const histWeeks = wantsHistory ? Array.from({ length: HIST_WEEKS }, (_, i) => shiftWeek(week, -(i + 1))) : [];
  const histOf = (w: string) =>
    supabase
      .from("order_items")
      .select("product_id, qty, unit, from_week, orders!inner(week_start), products!inner(area, unit)")
      .eq("restaurant_id", restaurant.id)
      .eq("orders.week_start", w);

  const [{ data: past }, { data: order }, { data: prevOrder }, histRes, { data: products }, { data: suppliers }] = await Promise.all([
    supabase.from("orders").select("week_start").eq("restaurant_id", restaurant.id).lte("week_start", openWeek).order("week_start", { ascending: false }),
    orderOf(week),
    orderOf(shiftWeek(week, -1)),
    Promise.all(histWeeks.map(histOf)),
    supabase
      .from("products")
      .select("id, area, section, name, unit, sort, supplier_id")
      .eq("restaurant_id", restaurant.id)
      .eq("active", true),
    supabase.from("suppliers").select("id, name, phone").eq("restaurant_id", restaurant.id),
  ]);

  const [{ data: rows }, { data: prevRows }] = await Promise.all([
    order ? supabase.from("order_items").select(ITEM_SELECT).eq("order_id", order.id) : Promise.resolve({ data: [] }),
    prevOrder
      ? supabase.from("order_items").select(ITEM_SELECT).eq("order_id", prevOrder.id).in("status", ["pendiente", "pedido"])
      : Promise.resolve({ data: [] }),
  ]);

  const weeks = [...new Set([openWeek, ...(past ?? []).map((o) => o.week_start)])];
  const history: HistRow[] = histRes.flatMap((r) => r.data ?? []).map((r) => ({
    week: r.orders.week_start,
    product_id: r.product_id,
    area: r.products.area as HistRow["area"],
    qty: Number(r.qty),
    unit: r.unit ?? r.products.unit,
    from_week: r.from_week,
  }));

  return (
    <>
      <PageHeader title="Pedido" subtitle={`Semana del ${dateEs(week)}`} />
      <PedidoBoard
        key={week}
        restaurant={{ id: restaurant.id, name: restaurant.name, slug: restaurant.slug }}
        week={week}
        weeks={weeks}
        orderId={order?.id ?? null}
        prevItems={(prevRows ?? []).map(toItem)}
        history={history}
        role={membership.role}
        areas={membership.areas}
        initialItems={(rows ?? []).map(toItem)}
        initialProducts={(products ?? []) as Product[]}
        suppliers={(suppliers ?? []) as Supplier[]}
      />
    </>
  );
}
