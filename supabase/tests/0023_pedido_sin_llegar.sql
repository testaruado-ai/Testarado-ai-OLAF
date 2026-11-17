-- Prueba de 0023 pedido sin llegar. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, despues de aplicar 0023. No sale nada por HTTP: los avisos con push encolan la llamada (0021), pero el raise final la deshace.
-- Usa a Paco (jefe de cocina) del restaurante 'olaf'. Semanas de 2027: no toca datos reales.
-- Sin assert: "if (...) is not true" tambien falla con null.
do $$
declare
  rid uuid;
  tz text;
  paco uuid;
  p_coc uuid;
  o_ant uuid;
  o uuid;
  n int;
  -- Miercoles 2027-03-03: lunes local de hoy = 2027-03-01, semana anterior = 2027-02-22.
  mie_1005 timestamptz;
  resumen text := '';
begin
  select x.id, coalesce(x.settings->>'timezone', 'America/Mexico_City') into rid, tz from public.restaurants x where x.slug = 'olaf';
  select m.user_id into paco from public.memberships m where m.restaurant_id = rid and m.username = 'paco' and m.role = 'jefe';
  select p.id into p_coc from public.products p where p.restaurant_id = rid and p.area = 'cocina' order by p.name limit 1;
  if (rid is not null and paco is not null and p_coc is not null
      and exists (select 1 from public.memberships m where m.user_id = paco and m.restaurant_id = rid and 'cocina' = any(m.areas))
      and exists (select 1 from public.restaurants x where x.id = rid and 'pedido' = any(x.modules))) is not true then
    raise exception 'faltan datos demo';
  end if;

  mie_1005 := (date '2027-03-03' + time '10:05') at time zone tz;

  -- Arranque limpio: sin pedidos de 2027 (los renglones se van en cascada) ni avisos de pedido.
  delete from public.orders where restaurant_id = rid and week_start between '2027-01-01' and '2027-12-31';
  delete from public.notificaciones where restaurant_id = rid and tipo in ('pedido_sin_llegar', 'pedido_recordatorio');
  insert into public.orders (restaurant_id, week_start) values (rid, '2027-02-22') returning id into o_ant;
  insert into public.orders (restaurant_id, week_start) values (rid, '2027-03-01') returning id into o;

  -- 1. Basico: renglon Pedido de Cocina de hace 4 dias en el pedido de esta semana, 1 aviso de 1 producto.
  insert into public.order_items (restaurant_id, order_id, product_id, qty, status, updated_at)
  values (rid, o, p_coc, 2, 'pedido', mie_1005 - interval '4 days');
  perform private.recordatorios_pedido(mie_1005);
  select count(*) into n from public.notificaciones x
  where x.user_id = paco and x.tipo = 'pedido_sin_llegar' and x.cuerpo = 'Cocina: 1 producto pedido hace 3 días o más no ha llegado.';
  if n <> 1 then raise exception 'basico: %', n; end if;
  resumen := resumen || 'basico; ';

  -- 2. Vuelto a pedir sin from_week: el original de la semana pasada sigue en Pedido y esta semana el producto esta en Pendiente.
  delete from public.notificaciones where restaurant_id = rid and tipo = 'pedido_sin_llegar';
  delete from public.order_items where order_id in (o, o_ant);
  insert into public.order_items (restaurant_id, order_id, product_id, qty, status, updated_at) values
    (rid, o_ant, p_coc, 2, 'pedido', mie_1005 - interval '8 days'),
    (rid, o, p_coc, 2, 'pendiente', mie_1005 - interval '1 day');
  perform private.recordatorios_pedido(mie_1005);
  select count(*) into n from public.notificaciones x where x.restaurant_id = rid and x.tipo = 'pedido_sin_llegar';
  if n <> 0 then raise exception 'vuelto a pedir avisa: %', n; end if;
  resumen := resumen || 'vuelto a pedir; ';

  -- 3. Mismo producto en Pedido en las dos semanas (y repetido en esta): el aviso dice 1 producto, no 2 ni 3.
  delete from public.notificaciones where restaurant_id = rid and tipo = 'pedido_sin_llegar';
  delete from public.order_items where order_id in (o, o_ant);
  insert into public.order_items (restaurant_id, order_id, product_id, qty, status, updated_at) values
    (rid, o_ant, p_coc, 2, 'pedido', mie_1005 - interval '8 days'),
    (rid, o, p_coc, 2, 'pedido', mie_1005 - interval '4 days'),
    (rid, o, p_coc, 1, 'pedido', mie_1005 - interval '4 days');
  perform private.recordatorios_pedido(mie_1005);
  select count(*) into n from public.notificaciones x where x.user_id = paco and x.tipo = 'pedido_sin_llegar';
  if n <> 1 then raise exception 'mismo producto, avisos: %', n; end if;
  select count(*) into n from public.notificaciones x
  where x.user_id = paco and x.tipo = 'pedido_sin_llegar' and x.cuerpo = 'Cocina: 1 producto pedido hace 3 días o más no ha llegado.';
  if n <> 1 then
    raise exception 'mismo producto: %',
      (select string_agg(x.cuerpo, ' | ') from public.notificaciones x where x.user_id = paco and x.tipo = 'pedido_sin_llegar');
  end if;
  resumen := resumen || 'mismo producto';

  raise exception 'OK: %', resumen;
end $$;
