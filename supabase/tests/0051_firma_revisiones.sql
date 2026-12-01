-- Prueba de 0051. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, después de aplicar 0051.
-- Usuarios de 'olaf': andres (dueño), edras (personal de cocina).
-- 1. El dueño guarda, ve y actualiza (upsert como la ruta); el check rechaza resultados inválidos.
-- 2. Una revisión con otra persona que no es la del recibo no pasa.
-- 3. El personal no la ve ni la escribe.
do $$
declare
  rid uuid; andres uuid; edras uuid; edras_staff uuid; otro_staff uuid; rec uuid; n int;
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select user_id into andres from public.memberships where restaurant_id = rid and username = 'andres';
  select s.id, s.user_id into edras_staff, edras from public.staff s where s.restaurant_id = rid and s.name = 'Edraz' and s.active;
  select s.id into otro_staff from public.staff s where s.restaurant_id = rid and s.id <> edras_staff limit 1;
  if (rid is not null and andres is not null and edras is not null and otro_staff is not null) is not true then
    raise exception 'faltan datos demo';
  end if;

  -- Recibo de prueba en una semana vieja, para no pisar uno real.
  delete from public.week_payments where restaurant_id = rid and staff_id = edras_staff and week = date '2026-01-05';
  insert into public.week_payments (restaurant_id, staff_id, week, dias, puntos, nomina, propina, sueldo_mensual, pago_fijo, propina_paid_at)
  values (rid, edras_staff, date '2026-01-05', 6, 6, 3000, 500, 14000, false, now())
  returning id into rec;

  -- 1. Dueño.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.firma_revisiones (week_payment_id, restaurant_id, staff_id, resultado, nota)
  values (rec, rid, edras_staff, 'no_se_ve', 'Falta su INE');
  insert into public.firma_revisiones (week_payment_id, restaurant_id, staff_id, resultado, nota, modelo)
  values (rec, rid, edras_staff, 'se_parece', 'Mismo trazo', 'prueba')
  on conflict (week_payment_id) do update set resultado = excluded.resultado, nota = excluded.nota, modelo = excluded.modelo;
  select count(*) into n from public.firma_revisiones where week_payment_id = rec and resultado = 'se_parece' and modelo = 'prueba';
  if n <> 1 then raise exception 'el dueño no ve o no actualizó la revisión'; end if;
  begin
    update public.firma_revisiones set resultado = 'tal_vez' where week_payment_id = rec;
    raise exception 'el check dejó pasar un resultado inválido';
  exception when check_violation then null;
  end;

  -- 2. Otra persona en el recibo de Edraz: la RLS la rechaza.
  begin
    update public.firma_revisiones set staff_id = otro_staff where week_payment_id = rec;
    raise exception 'pasó una revisión con otra persona';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- 3. Personal.
  perform set_config('request.jwt.claims', json_build_object('sub', edras, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.firma_revisiones where restaurant_id = rid;
  if n <> 0 then raise exception 'el personal ve % revisiones', n; end if;
  begin
    insert into public.firma_revisiones (week_payment_id, restaurant_id, staff_id, resultado, nota)
    values (rec, rid, edras_staff, 'se_parece', 'x');
    raise exception 'el personal pudo insertar';
  exception when insufficient_privilege then null;
  end;
  update public.firma_revisiones set nota = 'x' where week_payment_id = rec;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'el personal pudo actualizar'; end if;
  reset role;

  raise exception 'OK: firma_revisiones solo del dueño, con check, upsert y recibo de la misma persona';
end;
$$;
