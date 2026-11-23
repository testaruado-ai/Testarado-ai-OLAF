-- Prueba de 0037 actividad. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Antes de aplicar: pegar 0037 arriba de este bloque en la misma llamada de execute_sql. Después de aplicar: correr solo este bloque.
do $$
declare
  rid uuid;
  dueno uuid;
  barra uuid;    -- jefe con barra
  cocina uuid;   -- jefe sin barra
  personal uuid;
  prod uuid;
  vino uuid;
  ped uuid;
  lin uuid;
  n int;
  t text;
  resumen text := '';
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select user_id into dueno from public.memberships where restaurant_id = rid and role = 'dueno' limit 1;
  select user_id into barra from public.memberships where restaurant_id = rid and role = 'jefe' and 'barra' = any(areas) limit 1;
  select user_id into cocina from public.memberships where restaurant_id = rid and role = 'jefe' and not ('barra' = any(areas)) limit 1;
  select user_id into personal from public.memberships where restaurant_id = rid and role = 'personal' limit 1;
  select id into prod from public.products where restaurant_id = rid and area = 'barra' and active order by name limit 1;
  select id into vino from public.wines where restaurant_id = rid and name = 'Violante';

  -- Todo como el jefe de barra.
  perform set_config('request.jwt.claims', json_build_object('sub', barra, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1. Conteo de barra.
  insert into public.inventory_counts (restaurant_id, product_id, counted_on, bottles, points) values (rid, prod, current_date, 2, 0.4);
  -- 2. Producto: editar mínimo, quitar y regresar.
  update public.products set min_qty = coalesce(min_qty, 0) + 1 where id = prod;
  update public.products set active = false where id = prod;
  update public.products set active = true where id = prod;
  -- 3. Vino: botellas a mano, y un pedido recibido (el trigger anidado de stock no debe registrar otra vez).
  update public.wines set stock = stock + 1 where id = vino;
  insert into public.wine_orders (restaurant_id, ordered_on) values (rid, current_date) returning id into ped;
  insert into public.wine_order_lines (restaurant_id, wine_order_id, wine_id, qty, unit_cost) values (rid, ped, vino, 2, 100) returning id into lin;
  update public.wine_order_lines set received_at = now() where id = lin;
  reset role;

  select string_agg(tipo || coalesce('(' || detalle || ')', ''), ', ' order by at, tipo) into t
  from public.actividad where restaurant_id = rid and actor = barra and at >= now() - interval '1 minute';
  if (select count(*) from public.actividad where actor = barra and tipo = 'conteo' and detalle = '2.4' and area = 'barra') <> 1 then raise exception 'conteo: %', t; end if;
  if (select count(*) from public.actividad where actor = barra and tipo = 'producto_editado' and detalle like 'mín % → %') <> 1 then raise exception 'editado: %', t; end if;
  if (select count(*) from public.actividad where actor = barra and tipo in ('producto_quitado', 'producto_regresado')) <> 2 then raise exception 'quitar/regresar: %', t; end if;
  if (select count(*) from public.actividad where actor = barra and tipo = 'vino_botellas') <> 1 then raise exception 'botellas (el anidado no debe contar): %', t; end if;
  if (select count(*) from public.actividad where actor = barra and tipo = 'vino_recibido' and detalle = '2') <> 1 then raise exception 'recibido: %', t; end if;
  if (select count(*) from public.actividad where actor = barra and tipo = 'pedido_vino') <> 1 then raise exception 'pedido de vino: %', t; end if;
  resumen := resumen || 'registra: ' || t || '; ';

  -- 4. Quién ve qué.
  perform set_config('request.jwt.claims', json_build_object('sub', dueno, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.actividad where actor = barra;
  if n < 7 then raise exception 'el dueño ve % filas', n; end if;
  reset role;

  if cocina is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', cocina, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.actividad where actor = barra and area = 'barra';
    if n <> 0 then raise exception 'el jefe sin barra ve % filas de barra', n; end if;
    reset role;
    resumen := resumen || 'jefe sin barra no ve barra; ';
  end if;

  if personal is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', personal, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.actividad;
    if n <> 0 then raise exception 'el personal ve % filas', n; end if;
    begin
      insert into public.actividad (restaurant_id, tipo) values (rid, 'x');
      raise exception 'el personal pudo escribir';
    exception when insufficient_privilege then null;
    end;
    reset role;
    resumen := resumen || 'personal no ve ni escribe; ';
  end if;

  raise exception 'OK: %', resumen;
end $$;
