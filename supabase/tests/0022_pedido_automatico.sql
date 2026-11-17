-- Prueba de 0022 pedido automatico. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, despues de aplicar 0022. No sale nada por HTTP: los avisos con push encolan la llamada (0021), pero el raise final la deshace.
-- Usa a Paco (jefe de cocina y limpieza), Cristian (jefe de barra), Andres y soporte (duenos) del restaurante 'olaf'. Semanas de 2027: no toca datos reales.
-- Sin assert: "if (...) is not true" tambien falla con null.
do $$
declare
  rid uuid;
  tz text;
  paco uuid;
  cristian uuid;
  andres uuid;
  soporte uuid;
  duenos int;
  p_coc uuid;
  p_lim uuid;
  p_bar uuid;
  o uuid;
  paco_areas text[];
  r record;
  n int;
  -- Miercoles 2027-03-03 (lunes local de hoy = 2027-03-01) y domingo 2027-03-07 (el pedido que sigue es el del 2027-03-08).
  mie_1005 timestamptz;
  mie_0955 timestamptz;
  dom_1705 timestamptz;
  dom_1655 timestamptz;
  sab_1705 timestamptz;
  resumen text := '';
begin
  select x.id, coalesce(x.settings->>'timezone', 'America/Mexico_City') into rid, tz from public.restaurants x where x.slug = 'olaf';
  select m.user_id into paco from public.memberships m where m.restaurant_id = rid and m.username = 'paco' and m.role = 'jefe';
  select m.user_id into cristian from public.memberships m where m.restaurant_id = rid and m.username = 'cristian' and m.role = 'jefe';
  select m.user_id into andres from public.memberships m where m.restaurant_id = rid and m.username = 'andres' and m.role = 'dueno';
  select m.user_id into soporte from public.memberships m where m.restaurant_id = rid and m.username = 'soporte' and m.role = 'dueno';
  select m.areas into paco_areas from public.memberships m where m.user_id = paco and m.restaurant_id = rid;
  select count(*) into duenos from public.memberships m where m.restaurant_id = rid and m.role = 'dueno';
  select p.id into p_coc from public.products p where p.restaurant_id = rid and p.area = 'cocina' order by p.name limit 1;
  select p.id into p_lim from public.products p where p.restaurant_id = rid and p.area = 'limpieza' order by p.name limit 1;
  select p.id into p_bar from public.products p where p.restaurant_id = rid and p.area = 'barra' order by p.name limit 1;
  if (rid is not null and paco is not null and cristian is not null and andres is not null and soporte is not null
      and p_coc is not null and p_lim is not null and p_bar is not null
      and paco_areas @> array['cocina', 'limpieza'] and exists (select 1 from public.restaurants x where x.id = rid and 'pedido' = any(x.modules))) is not true then
    raise exception 'faltan datos demo';
  end if;

  mie_1005 := (date '2027-03-03' + time '10:05') at time zone tz;
  mie_0955 := (date '2027-03-03' + time '09:55') at time zone tz;
  dom_1705 := (date '2027-03-07' + time '17:05') at time zone tz;
  dom_1655 := (date '2027-03-07' + time '16:55') at time zone tz;
  sab_1705 := (date '2027-03-06' + time '17:05') at time zone tz;

  -- Arranque limpio: sin pedidos de 2027 (los renglones se van en cascada) ni avisos de pedido.
  delete from public.orders where restaurant_id = rid and week_start between '2027-01-01' and '2027-12-31';
  delete from public.notificaciones where restaurant_id = rid and tipo in ('pedido_sin_llegar', 'pedido_recordatorio');

  -- 1. Sin llegar: renglon Pedido de Cocina de hace 4 dias, en el pedido del lunes 2027-03-01.
  insert into public.orders (restaurant_id, week_start) values (rid, '2027-03-01') returning id into o;
  insert into public.order_items (restaurant_id, order_id, product_id, qty, status, updated_at)
  values (rid, o, p_coc, 2, 'pedido', mie_1005 - interval '4 days');
  n := private.recordatorios_pedido(mie_1005);
  if n < 1 then raise exception 'sin llegar: la vuelta creo %', n; end if;
  select count(*) into n from public.notificaciones x where x.user_id = paco and x.tipo = 'pedido_sin_llegar';
  if n <> 1 then raise exception 'sin llegar a Paco: %', n; end if;
  select * into r from public.notificaciones x where x.user_id = paco and x.tipo = 'pedido_sin_llegar';
  if (r.restaurant_id = rid and r.push and r.titulo = 'Pedido'
      and r.cuerpo = 'Cocina: 1 producto pedido hace 3 días o más no ha llegado.'
      and r.url = '/olaf/pedido?semana=2027-03-01'
      and r.clave = 'sin_llegar:' || rid || ':cocina:2027-03-03'
      and r.read_at is null and r.push_sent_at is null) is not true then
    raise exception 'sin llegar, aviso: %', row_to_json(r);
  end if;
  select count(*) into n from public.notificaciones x where x.user_id = andres and x.tipo = 'pedido_sin_llegar';
  if n <> 0 then raise exception 'sin llegar a Andres: %', n; end if;
  perform private.recordatorios_pedido(mie_1005);
  select count(*) into n from public.notificaciones x where x.user_id = paco and x.tipo = 'pedido_sin_llegar';
  if n <> 1 then raise exception 'sin llegar repitio: %', n; end if;
  delete from public.notificaciones where restaurant_id = rid and tipo in ('pedido_sin_llegar', 'pedido_recordatorio');
  perform private.recordatorios_pedido(mie_0955);
  select count(*) into n from public.notificaciones x where x.tipo = 'pedido_sin_llegar' and x.restaurant_id = rid;
  if n <> 0 then raise exception 'sin llegar antes de las 10:00: %', n; end if;
  -- Un renglon de hace menos de 3 dias no cuenta.
  -- updated_at solo se fija al insertar: el trigger set_updated_at lo pisa con now() en cada update.
  delete from public.order_items where order_id = o;
  insert into public.order_items (restaurant_id, order_id, product_id, qty, status, updated_at)
  values (rid, o, p_coc, 2, 'pedido', mie_1005 - interval '2 days');
  perform private.recordatorios_pedido(mie_1005);
  select count(*) into n from public.notificaciones x where x.tipo = 'pedido_sin_llegar' and x.restaurant_id = rid;
  if n <> 0 then raise exception 'sin llegar con renglon reciente: %', n; end if;
  delete from public.order_items where order_id = o;
  insert into public.order_items (restaurant_id, order_id, product_id, qty, status, updated_at)
  values (rid, o, p_coc, 2, 'pedido', mie_1005 - interval '4 days');
  resumen := resumen || 'sin llegar; ';

  -- 2. Original pasado: un renglon de la semana siguiente con from_week = su semana lo deja fuera.
  delete from public.notificaciones where restaurant_id = rid and tipo in ('pedido_sin_llegar', 'pedido_recordatorio');
  insert into public.orders (restaurant_id, week_start) values (rid, '2027-03-08') returning id into o;
  insert into public.order_items (restaurant_id, order_id, product_id, qty, status, from_week)
  values (rid, o, p_coc, 2, 'pendiente', '2027-03-01');
  perform private.recordatorios_pedido(mie_1005);
  select count(*) into n from public.notificaciones x where x.tipo = 'pedido_sin_llegar' and x.restaurant_id = rid;
  if n <> 0 then raise exception 'original pasado avisa: %', n; end if;
  delete from public.orders where id = o;
  resumen := resumen || 'original pasado; ';

  -- 3. Barra: renglon viejo de Barra, aviso a Cristian (y no a Paco).
  delete from public.notificaciones where restaurant_id = rid and tipo in ('pedido_sin_llegar', 'pedido_recordatorio');
  select o2.id into o from public.orders o2 where o2.restaurant_id = rid and o2.week_start = '2027-03-01';
  insert into public.order_items (restaurant_id, order_id, product_id, qty, status, updated_at)
  values (rid, o, p_bar, 1, 'pedido', mie_1005 - interval '5 days');
  perform private.recordatorios_pedido(mie_1005);
  select count(*) into n from public.notificaciones x
  where x.user_id = cristian and x.tipo = 'pedido_sin_llegar' and x.cuerpo = 'Barra: 1 producto pedido hace 3 días o más no ha llegado.'
    and x.clave = 'sin_llegar:' || rid || ':barra:2027-03-03';
  if n <> 1 then raise exception 'sin llegar a Cristian: %', n; end if;
  select count(*) into n from public.notificaciones x where x.user_id = paco and x.tipo = 'pedido_sin_llegar' and x.clave like '%:barra:%';
  if n <> 0 then raise exception 'barra llego a Paco: %', n; end if;
  resumen := resumen || 'barra; ';

  -- 4. Area sin jefe: Paco sin limpieza, el aviso de Limpieza llega a los duenos y no a Paco.
  delete from public.notificaciones where restaurant_id = rid and tipo in ('pedido_sin_llegar', 'pedido_recordatorio');
  insert into public.order_items (restaurant_id, order_id, product_id, qty, status, updated_at)
  values (rid, o, p_lim, 1, 'pedido', mie_1005 - interval '4 days');
  update public.memberships set areas = array['cocina'] where user_id = paco and restaurant_id = rid;
  perform private.recordatorios_pedido(mie_1005);
  select count(*) into n from public.notificaciones x
  where x.tipo = 'pedido_sin_llegar' and x.clave = 'sin_llegar:' || rid || ':limpieza:2027-03-03'
    and x.cuerpo = 'Limpieza: 1 producto pedido hace 3 días o más no ha llegado.'
    and x.user_id in (select m.user_id from public.memberships m where m.restaurant_id = rid and m.role = 'dueno');
  if n <> duenos then raise exception 'limpieza sin jefe a duenos: % (esperado %)', n, duenos; end if;
  select count(*) into n from public.notificaciones x where x.tipo = 'pedido_sin_llegar' and x.clave like '%:limpieza:%';
  if n <> duenos then raise exception 'limpieza sin jefe a alguien mas: %', n; end if;
  select count(*) into n from public.notificaciones x where x.user_id = paco and x.clave like '%:cocina:%';
  if n <> 1 then raise exception 'Paco sin su aviso de cocina: %', n; end if;
  update public.memberships set areas = paco_areas where user_id = paco and restaurant_id = rid;
  resumen := resumen || 'area sin jefe; ';

  -- 5. Recordatorio del domingo: sin pedido del lunes 2027-03-08, a Paco con Cocina y Limpieza; Barra no entra.
  delete from public.orders where restaurant_id = rid and week_start between '2027-01-01' and '2027-12-31';
  delete from public.notificaciones where restaurant_id = rid and tipo in ('pedido_sin_llegar', 'pedido_recordatorio');
  n := private.recordatorios_pedido(dom_1705);
  if n < 1 then raise exception 'recordatorio: la vuelta creo %', n; end if;
  select count(*) into n from public.notificaciones x where x.user_id = paco and x.tipo = 'pedido_recordatorio';
  if n <> 1 then raise exception 'recordatorio a Paco: %', n; end if;
  select * into r from public.notificaciones x where x.user_id = paco and x.tipo = 'pedido_recordatorio';
  if (r.restaurant_id = rid and r.push and r.titulo = 'Pedido'
      and r.cuerpo = 'Falta tu pedido de Cocina y Limpieza para la semana del 8 al 14 de marzo.'
      and r.url = '/olaf/pedido?semana=2027-03-08'
      and r.clave = 'recordar_pedido:' || rid || ':2027-03-08'
      and r.read_at is null and r.push_sent_at is null) is not true then
    raise exception 'recordatorio, aviso: %', row_to_json(r);
  end if;
  select count(*) into n from public.notificaciones x where x.user_id in (cristian, andres, soporte) and x.tipo = 'pedido_recordatorio';
  if n <> 0 then raise exception 'recordatorio a quien no toca: %', n; end if;
  perform private.recordatorios_pedido(dom_1705);
  select count(*) into n from public.notificaciones x where x.user_id = paco and x.tipo = 'pedido_recordatorio';
  if n <> 1 then raise exception 'recordatorio repitio: %', n; end if;
  -- Antes de las 17:00 no avisa.
  delete from public.notificaciones where restaurant_id = rid and tipo = 'pedido_recordatorio';
  perform private.recordatorios_pedido(dom_1655);
  select count(*) into n from public.notificaciones x where x.restaurant_id = rid and x.tipo = 'pedido_recordatorio';
  if n <> 0 then raise exception 'recordatorio antes de las 17:00: %', n; end if;
  -- Sabado 17:05: no es domingo.
  perform private.recordatorios_pedido(sab_1705);
  select count(*) into n from public.notificaciones x where x.restaurant_id = rid and x.tipo = 'pedido_recordatorio';
  if n <> 0 then raise exception 'recordatorio en sabado: %', n; end if;
  -- Con renglones de Cocina y Limpieza en el pedido del lunes: nada.
  insert into public.orders (restaurant_id, week_start) values (rid, '2027-03-08') returning id into o;
  insert into public.order_items (restaurant_id, order_id, product_id, qty, status) values
    (rid, o, p_coc, 1, 'pendiente'), (rid, o, p_lim, 1, 'pendiente');
  perform private.recordatorios_pedido(dom_1705);
  select count(*) into n from public.notificaciones x where x.restaurant_id = rid and x.tipo = 'pedido_recordatorio';
  if n <> 0 then raise exception 'recordatorio con pedido armado: %', n; end if;
  -- Solo falta Limpieza: el aviso nombra solo Limpieza.
  delete from public.order_items where order_id = o and product_id = p_lim;
  perform private.recordatorios_pedido(dom_1705);
  select count(*) into n from public.notificaciones x
  where x.user_id = paco and x.tipo = 'pedido_recordatorio' and x.cuerpo = 'Falta tu pedido de Limpieza para la semana del 8 al 14 de marzo.';
  if n <> 1 then raise exception 'recordatorio solo Limpieza: %', n; end if;
  resumen := resumen || 'recordatorio; ';

  -- 5b. Con 4 semanas de historial (sin from_week) en Cocina y Limpieza: pedido sugerido listo.
  delete from public.orders where restaurant_id = rid and week_start between '2027-01-01' and '2027-12-31';
  delete from public.notificaciones where restaurant_id = rid and tipo in ('pedido_sin_llegar', 'pedido_recordatorio');
  insert into public.orders (restaurant_id, week_start)
  select rid, w from unnest(array['2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22']::date[]) w;
  insert into public.order_items (restaurant_id, order_id, product_id, qty, status)
  select rid, x.id, p.id, 1, 'recibido' from public.orders x cross join unnest(array[p_coc, p_lim]) p(id)
  where x.restaurant_id = rid and x.week_start between '2027-02-01' and '2027-02-22';
  perform private.recordatorios_pedido(dom_1705);
  select count(*) into n from public.notificaciones x
  where x.user_id = paco and x.tipo = 'pedido_recordatorio' and x.cuerpo = 'Tu pedido sugerido de Cocina y Limpieza está listo para revisar.';
  if n <> 1 then
    raise exception 'recordatorio con historial: % (%)', n,
      (select string_agg(x.cuerpo, ' | ') from public.notificaciones x where x.user_id = paco and x.tipo = 'pedido_recordatorio');
  end if;
  -- Renglones copiados (from_week) no cuentan como historial.
  delete from public.notificaciones where restaurant_id = rid and tipo = 'pedido_recordatorio';
  update public.order_items set from_week = '2027-01-25' where restaurant_id = rid and product_id = p_lim;
  perform private.recordatorios_pedido(dom_1705);
  select count(*) into n from public.notificaciones x
  where x.user_id = paco and x.tipo = 'pedido_recordatorio' and x.cuerpo = 'Falta tu pedido de Cocina y Limpieza para la semana del 8 al 14 de marzo.';
  if n <> 1 then raise exception 'recordatorio con historial copiado: %', n; end if;
  resumen := resumen || 'historial; ';

  -- 6. Check: un tipo inventado falla; los nuevos pasan (ya probados arriba).
  begin
    insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
    values (rid, paco, 'inventado', 'x', 'x', '/olaf', 'prueba-check', false);
    raise exception 'el check dejo pasar un tipo inventado';
  exception when check_violation then null;
  end;
  resumen := resumen || 'check';

  raise exception 'OK: %', resumen;
end $$;
