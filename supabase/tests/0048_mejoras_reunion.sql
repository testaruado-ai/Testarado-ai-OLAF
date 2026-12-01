-- Prueba de 0048. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Usuarios de 'olaf': maria (jefa de sala), andres (dueño), edras (personal de cocina), alma (personal).
-- 1. Corte con venta de bebidas: se valida contra la venta y pasa a sales_days al aprobar.
-- 2. Bucket 'ine': solo el dueño sube y ve.
-- 3. Firma dibujada: firmar_recibo la exige, en la carpeta propia y subida por él; bucket 'firmas'.
-- 4. Turnos de 8 h y medio de 4 h.
do $$
declare
  rid uuid; maria uuid; andres uuid; edras uuid; edras_staff uuid; alma uuid;
  hoy date; foto text; c1 uuid; n int; b numeric; firma text; ajena text; rec uuid; r record;
begin
  select x.id, private.dia_laboral(now(), coalesce(x.settings->>'timezone', 'America/Mexico_City'))
    into rid, hoy from public.restaurants x where x.slug = 'olaf';
  select user_id into maria from public.memberships where restaurant_id = rid and username = 'maria';
  select user_id into andres from public.memberships where restaurant_id = rid and username = 'andres';
  select user_id into alma from public.memberships where restaurant_id = rid and username = 'alma';
  select s.id, s.user_id into edras_staff, edras from public.staff s where s.restaurant_id = rid and s.name = 'Edraz' and s.active;
  if (rid is not null and maria is not null and andres is not null and edras is not null and alma is not null) is not true then
    raise exception 'faltan datos demo';
  end if;

  -- 1. Corte con bebidas (día de ayer para no pisar un corte real de hoy).
  delete from public.cortes where restaurant_id = rid and day = hoy - 1;
  foto := rid || '/cortes/' || (hoy - 1) || '/' || gen_random_uuid() || '.jpg';
  insert into storage.objects (bucket_id, name, owner_id) values ('caja', foto, maria::text);
  perform set_config('request.jwt.claims', json_build_object('sub', maria, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.enviar_corte(rid, hoy - 1, 1000, 0, 500, 500, null, foto, 2000.01);
    raise exception 'aceptó bebidas mayores que la venta';
  exception when raise_exception then
    if sqlerrm <> 'La venta de bebidas no puede ser mayor que la venta del día' then raise; end if;
  end;
  c1 := public.enviar_corte(rid, hoy - 1, 1000, 0, 500, 500, null, foto, 800);
  -- La versión en línea (sin p_bebidas) sigue funcionando.
  perform public.enviar_corte(p_restaurant => rid, p_day => hoy - 1, p_cash => 1000, p_cash_tips => 0,
    p_debit => 500, p_credit => 500, p_nota => null, p_foto => foto);
  reset role;
  select bebidas into b from public.cortes where id = c1;
  if b is not null then raise exception 'el reenvío sin bebidas debía dejarlas vacías: %', b; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', maria, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.enviar_corte(rid, hoy - 1, 1000, 0, 500, 500, null, foto, 800);
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.aprobar_corte(c1);
  reset role;
  select bebidas into b from public.sales_days where restaurant_id = rid and day = hoy - 1;
  if b is distinct from 800 then raise exception 'sales_days.bebidas: %', b; end if;

  -- 2. INE: el dueño sube y ve; el personal no.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into storage.objects (bucket_id, name, owner_id) values ('ine', rid || '/' || edras_staff || '/a.jpg', andres::text);
  update public.staff set ine_frente = rid || '/' || edras_staff || '/a.jpg' where id = edras_staff;
  reset role;
  if (select ine_frente from public.staff where id = edras_staff) is null then raise exception 'no guardó el INE'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', edras, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('ine', rid || '/' || edras_staff || '/b.jpg', edras::text);
    raise exception 'el personal subió un INE';
  exception when insufficient_privilege then null;
  end;
  -- Desde 0052 cada quien ve SU propia INE; ninguna ajena.
  select count(*) into n from storage.objects where bucket_id = 'ine' and name not like rid || '/' || edras_staff || '/%';
  if n <> 0 then raise exception 'el personal ve INE ajenas: %', n; end if;
  reset role;

  -- 3. Firma dibujada. Recibo de Edraz con la propina pagada (como lo deja Finanzas el martes).
  delete from public.week_payments where restaurant_id = rid and staff_id = edras_staff and week = date '2026-01-05';
  insert into public.week_payments (restaurant_id, staff_id, week, dias, puntos, nomina, propina, sueldo_mensual, pago_fijo, propina_paid_at)
  values (rid, edras_staff, date '2026-01-05', 6, 6, 3000, 500, 14000, false, now())
  returning id into rec;
  firma := rid || '/' || edras || '/' || gen_random_uuid() || '.png';
  ajena := rid || '/' || alma || '/' || gen_random_uuid() || '.png';

  perform set_config('request.jwt.claims', json_build_object('sub', edras, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into storage.objects (bucket_id, name, owner_id) values ('firmas', firma, edras::text);
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('firmas', ajena, edras::text);
    raise exception 'subió firma en carpeta ajena';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('firmas', gen_random_uuid() || '/' || edras || '/x.png', edras::text);
    raise exception 'subió firma a otro restaurante';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.firmar_recibo(rec, 'Edraz Prueba');
    raise exception 'firmó sin dibujar';
  exception when raise_exception then
    if sqlerrm <> 'Dibuja tu firma' then raise; end if;
  end;
  begin
    perform public.firmar_recibo(rec, 'Edraz Prueba', ajena);
    raise exception 'firmó con firma ajena';
  exception when raise_exception then
    if sqlerrm <> 'Dibuja tu firma' then raise; end if;
  end;
  perform public.firmar_recibo(rec, 'Edraz Prueba', firma);
  select signed_firma into r from public.mis_recibos() where id = rec;
  if r.signed_firma is distinct from firma then raise exception 'mis_recibos no trae la firma'; end if;
  reset role;

  -- El dueño ve la firma; otra persona no.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from storage.objects where bucket_id = 'firmas' and name = firma;
  if n <> 1 then raise exception 'el dueño no ve la firma'; end if;
  begin
    insert into public.week_payments (restaurant_id, staff_id, week, dias, puntos, nomina, propina, sueldo_mensual, pago_fijo, signed_firma)
    values (rid, edras_staff, date '2026-01-12', 6, 6, 3000, 0, 14000, false, firma);
    raise exception 'insertó recibo con firma';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from storage.objects where bucket_id = 'firmas' and name = firma;
  if n <> 0 then raise exception 'otra persona ve la firma'; end if;
  reset role;

  -- 4. Turnos.
  if (select settings->'asistencia'->>'completo_h' from public.restaurants where id = rid) <> '8'
     or (select settings->'asistencia'->>'medio_h' from public.restaurants where id = rid) <> '4' then
    raise exception 'turnos sin cambiar';
  end if;

  raise exception 'OK: 0048 corte con bebidas, INE, firma dibujada y turnos';
end;
$$;
