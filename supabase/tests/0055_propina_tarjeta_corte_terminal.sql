-- Prueba de 0055. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Usa dos días de hace casi una semana y se detiene si ahí hay cortes o ventas reales.
-- 1. La app publicada (9 parámetros) sigue enviando cortes: propinas con tarjeta en 0, sin terminal y sin fotos de más.
-- 2. Con propinas y terminal que cuadra: se guardan y el aviso no dice nada de la terminal.
-- 3. Terminal que no cuadra: el aviso al dueño trae la diferencia, de más o de menos.
-- 4. Fotos de más: máximo 2, de la carpeta de ese día y subidas por quien envía.
-- 5. Al aprobar, las propinas con tarjeta pasan a la venta del día.
-- 6. Asistencias y puntos fijos: aceptan decimales y respetan sus topes.
-- 7. Cambiar el costo de un vino queda en Actividad, una sola vez.
do $$
declare
  rid uuid; maria uuid; andres uuid; hoy date; d1 date; d2 date;
  foto text; f2 text; f3 text; f4 text; otra text; c1 uuid; n0 int; n int; r record; s record; w record; lunes date;
begin
  select x.id, private.dia_caja(x.id, now()) into rid, hoy from public.restaurants x where x.slug = 'olaf';
  select user_id into maria from public.memberships where restaurant_id = rid and username = 'maria';
  select user_id into andres from public.memberships where restaurant_id = rid and username = 'andres';
  if (rid is not null and maria is not null and andres is not null) is not true then raise exception 'faltan datos demo'; end if;
  d1 := hoy - 6;
  d2 := hoy - 5;
  if exists (select 1 from public.cortes where restaurant_id = rid and day in (d1, d2))
     or exists (select 1 from public.sales_days where restaurant_id = rid and day in (d1, d2)) then
    raise exception 'hay cortes o ventas reales el % o el %: elige otros días', d1, d2;
  end if;

  foto := rid || '/cortes/' || d1 || '/' || gen_random_uuid() || '.jpg';
  f2 := rid || '/cortes/' || d1 || '/' || gen_random_uuid() || '.jpg';
  f3 := rid || '/cortes/' || d1 || '/' || gen_random_uuid() || '.jpg';
  f4 := rid || '/cortes/' || d1 || '/' || gen_random_uuid() || '.jpg';
  otra := rid || '/cortes/' || d2 || '/' || gen_random_uuid() || '.jpg';
  insert into storage.objects (bucket_id, name, owner_id)
  values ('caja', foto, maria::text), ('caja', f2, maria::text), ('caja', f3, maria::text), ('caja', f4, maria::text), ('caja', otra, maria::text);
  select count(*) into n0 from public.notificaciones where restaurant_id = rid and cuerpo like '%No cuadra con la terminal%';

  perform set_config('request.jwt.claims', json_build_object('sub', maria, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1
  c1 := public.enviar_corte(rid, d1, 1000, 50, 2000, 3000, null, foto);
  reset role;
  select * into r from public.cortes where id = c1;
  if (r.credit_tips, r.debit_tips, r.fotos) is distinct from (0::numeric, 0::numeric, '{}'::text[]) or r.terminal_total is not null then
    raise exception '1. llamada vieja: % % % %', r.credit_tips, r.debit_tips, r.terminal_total, r.fotos;
  end if;

  -- 2: tarjetas 2,000 + 3,000 + 300 + 200 = 5,500
  set local role authenticated;
  c1 := public.enviar_corte(rid, d1, 1000, 50, 2000, 3000, null, foto, null, 300, 200, 5500, array[f2, f3]);
  reset role;
  select * into r from public.cortes where id = c1;
  if (r.credit_tips, r.debit_tips, r.terminal_total, r.fotos) is distinct from (300::numeric, 200::numeric, 5500::numeric, array[f2, f3]) then
    raise exception '2. no guardó: % % % %', r.credit_tips, r.debit_tips, r.terminal_total, r.fotos;
  end if;
  select count(*) into n from public.notificaciones where restaurant_id = rid and cuerpo like '%No cuadra con la terminal%';
  if n <> n0 then raise exception '2. avisó descuadre con la terminal cuadrada'; end if;

  -- 3
  set local role authenticated;
  perform public.enviar_corte(rid, d1, 1000, 50, 2000, 3000, null, foto, null, 300, 200, 5575.75);
  perform public.enviar_corte(rid, d1, 1000, 50, 2000, 3000, null, foto, null, 300, 200, 5400);
  reset role;
  if not exists (select 1 from public.notificaciones where restaurant_id = rid and cuerpo like '%listo para aprobar. No cuadra con la terminal: trae $75.75 de más') then
    raise exception '3. falta el aviso de más';
  end if;
  if not exists (select 1 from public.notificaciones where restaurant_id = rid and cuerpo like '%No cuadra con la terminal: trae $100.00 de menos') then
    raise exception '3. falta el aviso de menos';
  end if;

  -- 4
  set local role authenticated;
  begin
    perform public.enviar_corte(rid, d1, 1000, 50, 2000, 3000, null, foto, null, 300, 200, 5500, array[f2, f3, f4]);
    raise exception '4. entraron 3 fotos de más';
  exception when others then
    if sqlerrm <> 'Revisa las fotos del corte' then raise; end if;
  end;
  begin
    perform public.enviar_corte(rid, d1, 1000, 50, 2000, 3000, null, foto, null, 300, 200, 5500, array[otra]);
    raise exception '4. entró una foto de otro día';
  exception when others then
    if sqlerrm <> 'Revisa las fotos del corte' then raise; end if;
  end;
  begin
    perform public.enviar_corte(rid, d1, 1000, 50, 2000, 3000, null, foto, null, -1, 200, 5500);
    raise exception '4. entró una propina negativa';
  exception when others then
    if sqlerrm <> 'Revisa los montos' then raise; end if;
  end;
  c1 := public.enviar_corte(rid, d1, 1000, 50, 2000, 3000, null, foto, null, 300, 200, 5500, array[f2]);
  reset role;

  -- 5
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.aprobar_corte(c1);
  reset role;
  select * into s from public.sales_days where restaurant_id = rid and day = d1;
  if (s.cash, s.cash_tips, s.debit, s.credit, s.credit_tips, s.debit_tips) is distinct from (1000::numeric, 50::numeric, 2000::numeric, 3000::numeric, 300::numeric, 200::numeric) then
    raise exception '5. venta del día: % % % % % %', s.cash, s.cash_tips, s.debit, s.credit, s.credit_tips, s.debit_tips;
  end if;

  -- 6
  lunes := date_trunc('week', hoy)::date - 70;
  select id into w from public.staff where restaurant_id = rid and active limit 1;
  insert into public.attendance_adjust (restaurant_id, week, staff_id, delta, total, tip_total) values (rid, lunes, w.id, 0, 6.5, 3.25);
  begin
    update public.attendance_adjust set total = 14.5 where restaurant_id = rid and week = lunes and staff_id = w.id;
    raise exception '6. entraron 14.5 asistencias';
  exception when check_violation then null;
  end;
  begin
    update public.attendance_adjust set tip_total = -1 where restaurant_id = rid and week = lunes and staff_id = w.id;
    raise exception '6. entraron puntos negativos';
  exception when check_violation then null;
  end;

  -- 7
  select id, name, cost into w from public.wines where restaurant_id = rid order by name limit 1;
  select count(*) into n0 from public.actividad where restaurant_id = rid and tipo = 'vino_editado' and objeto = left(w.name, 80);
  update public.wines set cost = 123.45 where id = w.id;
  select count(*) into n from public.actividad where restaurant_id = rid and tipo = 'vino_editado' and objeto = left(w.name, 80) and detalle like 'costo % → $123.45';
  if n <> 1 then raise exception '7. costo sin registro: %', n; end if;
  update public.wines set cost = 200, glass_price = 99 where id = w.id;
  select count(*) into n from public.actividad where restaurant_id = rid and tipo = 'vino_editado' and objeto = left(w.name, 80);
  if n <> n0 + 2 then raise exception '7. costo y precio juntos dejaron % registros, van 2', n - n0; end if;
  update public.wines set cost = 200 where id = w.id;
  select count(*) into n from public.actividad where restaurant_id = rid and tipo = 'vino_editado' and objeto = left(w.name, 80);
  if n <> n0 + 2 then raise exception '7. guardar el mismo costo dejó registro'; end if;

  raise exception 'OK: 0055 propina con tarjeta, terminal, fijos y costo de vino';
end;
$$;
