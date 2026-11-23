-- Prueba de 0040 (y del resto de ramas del trigger de 0037). Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Antes de aplicar: pegar 0040 arriba de este bloque en la misma llamada de execute_sql. Después de aplicar: correr solo este bloque.
-- Las escrituras van como postgres con el JWT puesto (auth.uid() = el actor), para tocar tablas que solo se escriben por funciones.
do $$
declare
  rid uuid; tz text; d date;
  dueno uuid; sala uuid;
  st uuid; st_area text; tpl uuid; prod uuid; ord uuid; vale uuid; c uuid; s uuid; e uuid; oi uuid;
  n int; t text; resumen text := '';
begin
  select id, coalesce(settings->>'timezone', 'America/Mexico_City') into rid, tz from public.restaurants where slug = 'olaf';
  d := (now() at time zone tz)::date + 40;
  select user_id into dueno from public.memberships where restaurant_id = rid and role = 'dueno' limit 1;
  select user_id into sala from public.memberships where restaurant_id = rid and role = 'jefe' and 'sala' = any(areas) limit 1;
  select id, area into st, st_area from public.staff where restaurant_id = rid and active limit 1;
  select id into tpl from public.task_templates where restaurant_id = rid and activa limit 1;
  select id into prod from public.products where restaurant_id = rid and area = 'cocina' and active limit 1;
  select id into ord from public.orders where restaurant_id = rid limit 1;

  -- 1. Gasto del dueño: área null; vale de la tarjeta: área sala; borrar el vale: gasto_borrado.
  perform set_config('request.jwt.claims', json_build_object('sub', dueno, 'role', 'authenticated')::text, true);
  insert into public.gastos (restaurant_id, day, monto, concepto, categoria, origen) values (rid, d, 48300.5, 'Renta prueba', 'Gastos fijos', 'dueno');
  perform set_config('request.jwt.claims', json_build_object('sub', sala, 'role', 'authenticated')::text, true);
  insert into public.gastos (restaurant_id, day, monto, concepto, origen, foto) values (rid, d, 350, 'Hielo prueba', 'tarjeta', rid::text || '/gastos/prueba.jpg') returning id into vale;
  delete from public.gastos where id = vale;
  if (select count(*) from public.actividad where tipo = 'gasto' and objeto = 'Renta prueba' and area is null and detalle = '$48,300.50') <> 1 then raise exception 'gasto del dueño mal registrado'; end if;
  if (select count(*) from public.actividad where tipo = 'gasto' and objeto = 'Hielo prueba' and area = 'sala' and detalle = '$350') <> 1 then raise exception 'vale mal registrado'; end if;
  if (select count(*) from public.actividad where tipo = 'gasto_borrado' and objeto = 'Hielo prueba' and actor = sala) <> 1 then raise exception 'vale borrado sin rastro'; end if;
  resumen := resumen || 'gastos ok; ';

  -- 2. Corte: subir, volver a subir pendiente, aprobar.
  insert into public.cortes (restaurant_id, day, cash, cash_tips, debit, credit, foto, subido_por) values (rid, d, 1000, 0, 2000, 300, rid::text || '/cortes/prueba.jpg', sala) returning id into c;
  update public.cortes set cash = 1100, subido_at = now() + interval '1 minute', estado = 'pendiente' where id = c;
  perform set_config('request.jwt.claims', json_build_object('sub', dueno, 'role', 'authenticated')::text, true);
  update public.cortes set estado = 'aprobado' where id = c;
  select string_agg(tipo || '(' || coalesce(detalle, '') || ')', ', ' order by at, tipo) into t from public.actividad where objeto = to_char(d, 'YYYY-MM-DD');
  if (select count(*) from public.actividad where tipo = 'corte_subido' and objeto = to_char(d, 'YYYY-MM-DD')) <> 2 then raise exception 'corte: %', t; end if;
  if (select count(*) from public.actividad where tipo = 'corte_aprobado' and objeto = to_char(d, 'YYYY-MM-DD')) <> 1 then raise exception 'corte aprobado: %', t; end if;
  resumen := resumen || 'cortes: ' || t || '; ';

  -- 3. Resto de tablas.
  perform set_config('request.jwt.claims', json_build_object('sub', sala, 'role', 'authenticated')::text, true);
  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, result) values (rid, st, d, 'entrada', now(), 'qr', 'qr');
  insert into public.shortages (restaurant_id, area, description, qty) values (rid, 'cocina', 'Limones prueba', '2 kg') returning id into s;
  update public.shortages set status = 'aprobado' where id = s;
  insert into public.task_checks (restaurant_id, template_id, day, texto, done_by_user, done_at) values (rid, tpl, d, 'Tarea prueba', sala, now());
  insert into public.task_extras (restaurant_id, day, staff_id, area, texto, created_by) values (rid, d, st, st_area, 'Extra prueba', sala) returning id into e;
  update public.task_extras set done_at = now(), done_by_user = sala where id = e;
  insert into public.order_items (restaurant_id, order_id, product_id, qty, unit) values (rid, ord, prod, 2, 'kg') returning id into oi;
  update public.order_items set status = 'pedido' where id = oi;
  insert into public.tip_deductions (restaurant_id, week, amount, note) values (rid, date_trunc('week', d)::date, 350, '7 vasos rotos prueba');
  select string_agg(distinct tipo, ', ') into t from public.actividad where actor = sala and at >= now() - interval '1 minute';
  if t not like '%marca%' or t not like '%faltante%' or t not like '%faltante_aprobado%' or t not like '%tarea%' or t not like '%tarea_extra%'
     or t not like '%tarea_extra_hecha%' or t not like '%pedido_agregado%' or t not like '%pedido_pedido%' or t not like '%descuento%' then
    raise exception 'faltan tipos: %', t;
  end if;
  if (select count(*) from public.actividad where tipo = 'marca' and actor = sala and area is not null) <> 0 then raise exception 'la marca tiene área'; end if;
  resumen := resumen || 'todas las tablas: ' || t || '; ';

  -- 4. Quién ve qué: el jefe de sala ve el vale y no el gasto del dueño ni las marcas.
  perform set_config('request.jwt.claims', json_build_object('sub', sala, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if (select count(*) from public.actividad where objeto = 'Renta prueba') <> 0 then raise exception 'el jefe de sala ve el gasto del dueño'; end if;
  if (select count(*) from public.actividad where objeto = 'Hielo prueba') < 1 then raise exception 'el jefe de sala no ve su vale'; end if;
  reset role;
  resumen := resumen || 'jefe de sala no ve gastos del dueño; ';

  -- 5. Una hora mal escrita en settings no truena la tarea avisos.
  update public.restaurants set settings = settings || '{"resumen_hora": "99:99"}'::jsonb where id = rid;
  perform private.recordatorios_resumen(((d + time '23:40') at time zone tz));
  resumen := resumen || 'hora mala no truena; ';

  raise exception 'OK: %', resumen;
end $$;
