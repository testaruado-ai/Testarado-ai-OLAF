-- 0004 indices_fk: advisor de performance (unindexed_foreign_keys). Las FK compuestas (x_id, restaurant_id)
-- necesitan un índice con esas columnas al frente; reemplaza los índices de una sola columna de 0001.

drop index public.products_supplier_id_idx;
create index on public.products (supplier_id, restaurant_id);

drop index public.order_items_order_id_idx;
drop index public.order_items_product_id_idx;
create index on public.order_items (order_id, restaurant_id);
create index on public.order_items (product_id, restaurant_id);

drop index public.shortages_product_id_idx;
create index on public.shortages (product_id, restaurant_id);

drop index public.inventory_counts_product_id_counted_on_idx;
create index on public.inventory_counts (product_id, restaurant_id, counted_on desc);

create index on public.attendance (staff_id, restaurant_id);

drop index public.wines_supplier_id_idx;
create index on public.wines (supplier_id, restaurant_id);

drop index public.wine_orders_supplier_id_idx;
create index on public.wine_orders (supplier_id, restaurant_id);

drop index public.wine_order_lines_wine_order_id_idx;
drop index public.wine_order_lines_wine_id_idx;
create index on public.wine_order_lines (wine_order_id, restaurant_id);
create index on public.wine_order_lines (wine_id, restaurant_id);
