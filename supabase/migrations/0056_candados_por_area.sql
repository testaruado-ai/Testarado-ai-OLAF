-- 0056: candados por área en la base, y la propina ya no se sella en $0 a quien lleva puntos.
-- Escaneo del 4 dic. Hasta hoy la base solo pedía rol dueño o jefe: el área (pedido, conteo de barra, faltantes, vinos)
-- y "solo el dueño" (precios de carta, pasar un faltante a pedido) vivían en la pantalla. Desde la app nadie podía
-- saltárselo; con una llamada directa a la base, sí. Las reglas son las mismas que ya aplica la pantalla.

-- 1. Dueño, o jefe de esa área.
create function private.manda_en(rid uuid, p_area text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.restaurant_id = rid and m.user_id = (select auth.uid())
      and (m.role = 'dueno' or (m.role = 'jefe' and p_area = any (m.areas)))
  )
$$;
create function private.area_de_producto(pid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select p.area from public.products p where p.id = pid
$$;
revoke all on function private.manda_en(uuid, text), private.area_de_producto(uuid) from public, anon;
grant execute on function private.manda_en(uuid, text), private.area_de_producto(uuid) to authenticated;

-- 2. Pedido: cada renglón es del área de su producto (como canEdit en Pedido y "Pasar al pedido" de Barra).
drop policy order_items_insert on public.order_items;
drop policy order_items_update on public.order_items;
drop policy order_items_delete on public.order_items;
create policy order_items_insert on public.order_items for insert to authenticated
  with check (private.manda_en(restaurant_id, private.area_de_producto(product_id)));
create policy order_items_update on public.order_items for update to authenticated
  using (private.manda_en(restaurant_id, private.area_de_producto(product_id)))
  with check (private.manda_en(restaurant_id, private.area_de_producto(product_id)));
create policy order_items_delete on public.order_items for delete to authenticated
  using (private.manda_en(restaurant_id, private.area_de_producto(product_id)));

-- El pedido de la semana es de todas las áreas: borrarlo se lleva todos sus renglones. La app nunca lo borra.
drop policy orders_delete on public.orders;
create policy orders_delete on public.orders for delete to authenticated
  using (private.has_role(restaurant_id, array['dueno']));

-- 3. Conteo de barra: del área del producto.
drop policy inventory_counts_insert on public.inventory_counts;
drop policy inventory_counts_update on public.inventory_counts;
drop policy inventory_counts_delete on public.inventory_counts;
create policy inventory_counts_insert on public.inventory_counts for insert to authenticated
  with check (private.manda_en(restaurant_id, private.area_de_producto(product_id)));
create policy inventory_counts_update on public.inventory_counts for update to authenticated
  using (private.manda_en(restaurant_id, private.area_de_producto(product_id)))
  with check (private.manda_en(restaurant_id, private.area_de_producto(product_id)));
create policy inventory_counts_delete on public.inventory_counts for delete to authenticated
  using (private.manda_en(restaurant_id, private.area_de_producto(product_id)));

-- 4. Faltantes: el jefe aprueba los de su área; pasarlos a "pedido" o "resuelto" es del dueño. Reportar no cambia.
drop policy shortages_update on public.shortages;
drop policy shortages_delete on public.shortages;
create policy shortages_update on public.shortages for update to authenticated
  using (private.has_role(restaurant_id, array['dueno']) or (private.manda_en(restaurant_id, area) and status in ('capturado', 'aprobado')))
  with check (private.has_role(restaurant_id, array['dueno']) or (private.manda_en(restaurant_id, area) and status in ('capturado', 'aprobado')));
create policy shortages_delete on public.shortages for delete to authenticated
  using (private.manda_en(restaurant_id, area));

-- 5. Vinos y su pedido a proveedor: del área de barra. Leer no cambia.
drop policy wines_insert on public.wines;
drop policy wines_update on public.wines;
drop policy wines_delete on public.wines;
create policy wines_insert on public.wines for insert to authenticated with check (private.manda_en(restaurant_id, 'barra'));
create policy wines_update on public.wines for update to authenticated
  using (private.manda_en(restaurant_id, 'barra')) with check (private.manda_en(restaurant_id, 'barra'));
create policy wines_delete on public.wines for delete to authenticated using (private.manda_en(restaurant_id, 'barra'));

drop policy wine_orders_insert on public.wine_orders;
drop policy wine_orders_update on public.wine_orders;
drop policy wine_orders_delete on public.wine_orders;
create policy wine_orders_insert on public.wine_orders for insert to authenticated with check (private.manda_en(restaurant_id, 'barra'));
create policy wine_orders_update on public.wine_orders for update to authenticated
  using (private.manda_en(restaurant_id, 'barra')) with check (private.manda_en(restaurant_id, 'barra'));
create policy wine_orders_delete on public.wine_orders for delete to authenticated using (private.manda_en(restaurant_id, 'barra'));

drop policy wine_order_lines_insert on public.wine_order_lines;
drop policy wine_order_lines_update on public.wine_order_lines;
drop policy wine_order_lines_delete on public.wine_order_lines;
create policy wine_order_lines_insert on public.wine_order_lines for insert to authenticated with check (private.manda_en(restaurant_id, 'barra'));
create policy wine_order_lines_update on public.wine_order_lines for update to authenticated
  using (private.manda_en(restaurant_id, 'barra')) with check (private.manda_en(restaurant_id, 'barra'));
create policy wine_order_lines_delete on public.wine_order_lines for delete to authenticated using (private.manda_en(restaurant_id, 'barra'));

-- 6. Precio de carta y precio por copa: solo el dueño (en la pantalla ya es así). Sin sesión (trabajos de la base) pasa.
create function private.wines_precio_dueno() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is null or private.has_role(new.restaurant_id, array['dueno']) then return new; end if;
  if tg_op = 'INSERT' then
    if new.bottle_price_override is not null or new.glass_price is not null then
      raise exception 'Solo el dueño pone los precios de carta' using errcode = 'P0001';
    end if;
  elsif new.bottle_price_override is distinct from old.bottle_price_override or new.glass_price is distinct from old.glass_price then
    raise exception 'Solo el dueño cambia los precios de carta' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.wines_precio_dueno() from public, anon, authenticated;
create trigger wines_precio_dueno before insert or update on public.wines
  for each row execute function private.wines_precio_dueno();

-- 7. Propina en $0: solo nace pagada para quien no lleva puntos de propina. Con puntos y la bolsa todavía en $0
--    (se pagó la nómina antes de capturar la venta) se deja abierta; antes quedaba sellada en $0 y sin casilla.
create or replace function private.propina_cero_pagada() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.propina_paid_at is null and new.propina = 0 and new.puntos = 0 then
    new.propina_paid_at := new.paid_at;
  end if;
  return new;
end;
$$;

-- 8. Señal en vivo para todo el personal. No lleva datos: solo dice "algo cambió" en un tema, para que la pantalla
--    abierta vuelva a leer. Tareas y Mi nómina no tenían tiempo real porque el personal no lee `actividad`.
--    ambito: el área de la tarea, el usuario dueño del recibo, o 'dueno' para lo que mueve Finanzas.
create table public.pulsos (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  tema text not null check (tema in ('tareas', 'nomina', 'finanzas')),
  ambito text not null,
  at timestamptz not null default now(),
  primary key (restaurant_id, tema, ambito)
);
alter table public.pulsos enable row level security;
revoke all on public.pulsos from anon, authenticated;
grant select on public.pulsos to authenticated;
-- Las tareas las ve cualquiera del restaurante (la señal no dice qué cambió); la de nómina, solo quien recibe ese
-- recibo; la de Finanzas, solo el dueño.
create policy pulsos_select on public.pulsos for select to authenticated
  using (private.is_member(restaurant_id) and (
    tema = 'tareas'
    or (tema = 'nomina' and ambito = (select auth.uid())::text)
    or (tema = 'finanzas' and private.has_role(restaurant_id, array['dueno']))
  ));
alter publication supabase_realtime add table public.pulsos;

create function private.pulso(rid uuid, p_tema text, p_ambito text) returns void
language sql security definer set search_path = '' as $$
  insert into public.pulsos (restaurant_id, tema, ambito) values (rid, p_tema, p_ambito)
  on conflict (restaurant_id, tema, ambito) do update set at = now()
$$;

create function private.pulso_tareas() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_area text;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_table_name = 'task_checks' then
    select t.area into v_area from public.task_templates t where t.id = r.template_id;
  else
    v_area := r.area;
  end if;
  if v_area is not null then perform private.pulso(r.restaurant_id, 'tareas', v_area); end if;
  return null;
end;
$$;

create function private.pulso_nomina() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_user uuid;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select s.user_id into v_user from public.staff s where s.id = r.staff_id;
  if v_user is not null then perform private.pulso(r.restaurant_id, 'nomina', v_user::text); end if;
  return null;
end;
$$;

-- Lo que cambia el cierre de la semana (venta, asistencia, ajustes, descuentos, pagos): Finanzas abierta en otro
-- aparato vuelve a leer. `actividad` no anota estos cambios.
create function private.pulso_finanzas() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  perform private.pulso(r.restaurant_id, 'finanzas', 'dueno');
  return null;
end;
$$;
revoke all on function private.pulso(uuid, text, text), private.pulso_tareas(), private.pulso_nomina(), private.pulso_finanzas() from public, anon, authenticated;

create trigger task_checks_pulso after insert or update or delete on public.task_checks
  for each row execute function private.pulso_tareas();
create trigger task_extras_pulso after insert or update or delete on public.task_extras
  for each row execute function private.pulso_tareas();
create trigger week_payments_pulso after insert or update or delete on public.week_payments
  for each row execute function private.pulso_nomina();
create trigger week_payments_pulso_finanzas after insert or update or delete on public.week_payments
  for each row execute function private.pulso_finanzas();
create trigger sales_days_pulso after insert or update or delete on public.sales_days
  for each row execute function private.pulso_finanzas();
create trigger attendance_pulso after insert or update or delete on public.attendance
  for each row execute function private.pulso_finanzas();
create trigger attendance_adjust_pulso after insert or update or delete on public.attendance_adjust
  for each row execute function private.pulso_finanzas();
create trigger tip_deductions_pulso after insert or update or delete on public.tip_deductions
  for each row execute function private.pulso_finanzas();

-- 9. Firma contra INE: el resultado lo escribe la sesión del empleado al firmar, así que queda "sin comparar"
--    (modelo null) y la ruta del dueño lo vuelve a comparar con su sesión (porRevisar) y lo pisa. Antes el empleado
--    podía escribirse "se_parece" con un modelo y nadie lo volvía a revisar. p_modelo se conserva para no romper la app.
create or replace function public.registrar_revision_firma(p_recibo uuid, p_resultado text, p_nota text, p_modelo text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rid uuid;
  v_staff uuid;
  v_firmado timestamptz;
  v_nota text := btrim(coalesce(p_nota, ''));
begin
  select p.restaurant_id, p.staff_id, p.signed_at into v_rid, v_staff, v_firmado
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where p.id = p_recibo and s.user_id = (select auth.uid())
  for update of p;
  if not found then raise exception 'Ese recibo no es tuyo'; end if;
  if v_firmado is null then raise exception 'Ese recibo no está firmado'; end if;
  if exists (select 1 from public.firma_revisiones r where r.week_payment_id = p_recibo) then
    raise exception 'Esa firma ya tiene revisión';
  end if;
  if p_resultado is null or p_resultado not in ('se_parece', 'no_se_parece', 'no_se_ve') then
    raise exception 'Resultado inválido';
  end if;
  if char_length(v_nota) not between 1 and 200 then raise exception 'Nota inválida'; end if;

  insert into public.firma_revisiones (week_payment_id, restaurant_id, staff_id, resultado, nota, modelo)
  values (p_recibo, v_rid, v_staff, p_resultado, v_nota, null);
end;
$$;
