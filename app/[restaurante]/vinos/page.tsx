import { BookOpen, Truck } from "lucide-react";
import { LiveRefresh } from "@/components/inicio/live-refresh";
import { PageHeader } from "@/components/shell/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WineOrder } from "@/components/vinos/wine-order";
import { SubirFactura } from "@/components/vinos/subir-factura";
import { AgregarVino } from "@/components/vinos/vino-dialog";
import { WineTable } from "@/components/vinos/wine-table";
import { puedeSubir } from "@/app/api/vinos/leer-factura/reglas";
import type { SavedOrder } from "@/components/vinos/order-doc";
import { WINE_SELECT, type Wine } from "@/components/vinos/types";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

export default async function Page({ params }: { params: Promise<{ restaurante: string }> }) {
  const { restaurant, membership } = await requireModule((await params).restaurante, "vinos");
  const supabase = await createClient();
  const [{ data: rows }, { data: sup }, { data: hist }] = await Promise.all([
    supabase.from("wines").select(WINE_SELECT).eq("restaurant_id", restaurant.id).order("name"),
    supabase.from("suppliers").select("id, name, email, phone").eq("restaurant_id", restaurant.id).order("name"),
    // Ultimos pedidos: el primero fija el proveedor por defecto y todos alimentan el historial.
    supabase
      .from("wine_orders")
      .select("id, supplier_id, ordered_on, wine_order_lines(id, wine_id, qty, unit_cost, received_at)")
      .eq("restaurant_id", restaurant.id)
      .order("ordered_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(10),
  ]);
  const orders: SavedOrder[] = (hist ?? []).map(({ wine_order_lines, ...o }) => ({ ...o, lines: wine_order_lines }));
  const wines = (rows ?? []) as Wine[];
  const withCost = new Set(wines.filter((w) => w.cost != null).map((w) => w.supplier_id));
  const suppliers = (sup ?? []).filter((s) => withCost.has(s.id));

  const canEdit = membership.role === "dueno" || (membership.role === "jefe" && membership.areas.includes("barra"));

  return (
    <>
      <LiveRefresh restaurantId={restaurant.id} tablas={["actividad"]} />
      <PageHeader title="Vinos" subtitle={`${wines.length} etiquetas · ${wines.filter((w) => w.on_list).length} en carta`}
        actions={
          <div className="flex flex-wrap gap-2">
            {canEdit && <AgregarVino restaurantId={restaurant.id} wines={wines} isOwner={membership.role === "dueno"} />}
            {puedeSubir(membership.role) && <SubirFactura restaurantId={restaurant.id} slug={restaurant.slug} vinos={wines} proveedores={sup ?? []} pedidos={orders} />}
          </div>
        }
      />
      <Tabs defaultValue="catalogo" className="gap-4">
        <TabsList className="h-auto">
          <TabsTrigger value="catalogo" className="min-h-11 px-4">
            <BookOpen strokeWidth={1.75} aria-hidden />
            Catálogo
          </TabsTrigger>
          <TabsTrigger value="pedido" className="min-h-11 px-4">
            <Truck strokeWidth={1.75} aria-hidden />
            Pedido a proveedor
          </TabsTrigger>
        </TabsList>
        <TabsContent value="catalogo" keepMounted>
          <WineTable restaurantId={restaurant.id} wines={wines} step={restaurant.settings.wine_rounding_step} canEdit={canEdit} isOwner={membership.role === "dueno"} />
        </TabsContent>
        <TabsContent value="pedido">
          <WineOrder
            restaurantId={restaurant.id}
            timezone={restaurant.settings.timezone}
            suppliers={suppliers}
            allSuppliers={sup ?? []}
            defaultSupplierId={orders[0]?.supplier_id ?? null}
            wines={wines}
            canEdit={canEdit}
            brand={restaurant.brand}
            restaurantName={restaurant.name}
            orders={orders}
          />
        </TabsContent>
      </Tabs>
    </>
  );
}
