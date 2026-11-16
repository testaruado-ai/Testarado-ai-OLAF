-- 0002 rls: funciones de membresía, RLS, políticas por comando y grants.
-- Matriz: spec 6.2 / brief Tarea 3. anon no recibe nada.

create function private.is_member(rid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.restaurant_id = rid and m.user_id = (select auth.uid())
  )
$$;

create function private.has_role(rid uuid, roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.restaurant_id = rid and m.user_id = (select auth.uid()) and m.role = any (roles)
  )
$$;

revoke all on function private.is_member(uuid), private.has_role(uuid, text[]) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_member(uuid), private.has_role(uuid, text[]) to authenticated;

-- Supabase da todo a anon y authenticated por default: se quita y se da solo lo necesario.
revoke all on public.restaurants, public.memberships, public.suppliers, public.products, public.orders,
  public.order_items, public.shortages, public.inventory_counts, public.sales_days, public.staff,
  public.attendance, public.wines, public.wine_orders, public.wine_order_lines, public.packs
  from anon, authenticated;
grant select, insert, update, delete on public.restaurants, public.memberships, public.suppliers, public.products,
  public.orders, public.order_items, public.shortages, public.inventory_counts, public.sales_days, public.staff,
  public.attendance, public.wines, public.wine_orders, public.wine_order_lines, public.packs
  to authenticated;

alter table public.restaurants enable row level security;
alter table public.memberships enable row level security;
alter table public.suppliers enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.shortages enable row level security;
alter table public.inventory_counts enable row level security;
alter table public.sales_days enable row level security;
alter table public.staff enable row level security;
alter table public.attendance enable row level security;
alter table public.wines enable row level security;
alter table public.wine_orders enable row level security;
alter table public.wine_order_lines enable row level security;
alter table public.packs enable row level security;

-- restaurants: ve el miembro, edita el dueño. Alta y baja solo por SQL.
create policy restaurants_select on public.restaurants for select to authenticated using (private.is_member(id));
create policy restaurants_update on public.restaurants for update to authenticated
  using (private.has_role(id, array['dueno'])) with check (private.has_role(id, array['dueno']));

-- memberships: filas propias o el dueño del restaurante. Escritura solo por SQL.
create policy memberships_select on public.memberships for select to authenticated
  using (user_id = (select auth.uid()) or private.has_role(restaurant_id, array['dueno']));

-- Operación: ve cualquier miembro, escriben dueño y jefe.
create policy suppliers_select on public.suppliers for select to authenticated using (private.is_member(restaurant_id));
create policy suppliers_insert on public.suppliers for insert to authenticated with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy suppliers_update on public.suppliers for update to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe'])) with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy suppliers_delete on public.suppliers for delete to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe']));

create policy products_select on public.products for select to authenticated using (private.is_member(restaurant_id));
create policy products_insert on public.products for insert to authenticated with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy products_update on public.products for update to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe'])) with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy products_delete on public.products for delete to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe']));

create policy orders_select on public.orders for select to authenticated using (private.is_member(restaurant_id));
create policy orders_insert on public.orders for insert to authenticated with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy orders_update on public.orders for update to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe'])) with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy orders_delete on public.orders for delete to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe']));

create policy order_items_select on public.order_items for select to authenticated using (private.is_member(restaurant_id));
create policy order_items_insert on public.order_items for insert to authenticated with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy order_items_update on public.order_items for update to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe'])) with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy order_items_delete on public.order_items for delete to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe']));

create policy inventory_counts_select on public.inventory_counts for select to authenticated using (private.is_member(restaurant_id));
create policy inventory_counts_insert on public.inventory_counts for insert to authenticated with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy inventory_counts_update on public.inventory_counts for update to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe'])) with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy inventory_counts_delete on public.inventory_counts for delete to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe']));

create policy packs_select on public.packs for select to authenticated using (private.is_member(restaurant_id));
create policy packs_insert on public.packs for insert to authenticated with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy packs_update on public.packs for update to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe'])) with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy packs_delete on public.packs for delete to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe']));

-- shortages: cualquier miembro captura (solo como 'capturado'; aprobar es de dueño y jefe).
create policy shortages_select on public.shortages for select to authenticated using (private.is_member(restaurant_id));
create policy shortages_insert on public.shortages for insert to authenticated
  with check (private.is_member(restaurant_id) and (status = 'capturado' or private.has_role(restaurant_id, array['dueno', 'jefe'])));
create policy shortages_update on public.shortages for update to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe'])) with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy shortages_delete on public.shortages for delete to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe']));

-- Vinos: solo dueño y jefe, para ver y para escribir.
create policy wines_select on public.wines for select to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy wines_insert on public.wines for insert to authenticated with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy wines_update on public.wines for update to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe'])) with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy wines_delete on public.wines for delete to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe']));

create policy wine_orders_select on public.wine_orders for select to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy wine_orders_insert on public.wine_orders for insert to authenticated with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy wine_orders_update on public.wine_orders for update to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe'])) with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy wine_orders_delete on public.wine_orders for delete to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe']));

create policy wine_order_lines_select on public.wine_order_lines for select to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy wine_order_lines_insert on public.wine_order_lines for insert to authenticated with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy wine_order_lines_update on public.wine_order_lines for update to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe'])) with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy wine_order_lines_delete on public.wine_order_lines for delete to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe']));

-- Dinero: solo el dueño.
create policy sales_days_select on public.sales_days for select to authenticated using (private.has_role(restaurant_id, array['dueno']));
create policy sales_days_insert on public.sales_days for insert to authenticated with check (private.has_role(restaurant_id, array['dueno']));
create policy sales_days_update on public.sales_days for update to authenticated using (private.has_role(restaurant_id, array['dueno'])) with check (private.has_role(restaurant_id, array['dueno']));
create policy sales_days_delete on public.sales_days for delete to authenticated using (private.has_role(restaurant_id, array['dueno']));

create policy staff_select on public.staff for select to authenticated using (private.has_role(restaurant_id, array['dueno']));
create policy staff_insert on public.staff for insert to authenticated with check (private.has_role(restaurant_id, array['dueno']));
create policy staff_update on public.staff for update to authenticated using (private.has_role(restaurant_id, array['dueno'])) with check (private.has_role(restaurant_id, array['dueno']));
create policy staff_delete on public.staff for delete to authenticated using (private.has_role(restaurant_id, array['dueno']));

create policy attendance_select on public.attendance for select to authenticated using (private.has_role(restaurant_id, array['dueno']));
create policy attendance_insert on public.attendance for insert to authenticated with check (private.has_role(restaurant_id, array['dueno']));
create policy attendance_update on public.attendance for update to authenticated using (private.has_role(restaurant_id, array['dueno'])) with check (private.has_role(restaurant_id, array['dueno']));
create policy attendance_delete on public.attendance for delete to authenticated using (private.has_role(restaurant_id, array['dueno']));
