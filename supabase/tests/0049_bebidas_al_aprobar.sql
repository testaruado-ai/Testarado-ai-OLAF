-- Prueba de 0049. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- maria (jefa de sala) manda cortes sin bebidas; andres (dueño) ya había escrito bebidas en Ventas.
do $$
declare
  rid uuid; maria uuid; andres uuid; hoy date; foto text; c1 uuid; b numeric;
begin
  select x.id, private.dia_laboral(now(), coalesce(x.settings->>'timezone', 'America/Mexico_City'))
    into rid, hoy from public.restaurants x where x.slug = 'olaf';
  select user_id into maria from public.memberships where restaurant_id = rid and username = 'maria';
  select user_id into andres from public.memberships where restaurant_id = rid and username = 'andres';
  if (rid is not null and maria is not null and andres is not null) is not true then raise exception 'faltan datos demo'; end if;

  -- 1. Venta de 2,000 con 500 de bebidas escritas por el dueño; corte igual sin bebidas: se quedan las 500.
  delete from public.cortes where restaurant_id = rid and day in (hoy - 1, hoy - 2);
  delete from public.sales_days where restaurant_id = rid and day in (hoy - 1, hoy - 2);
  insert into public.sales_days (restaurant_id, day, cash, cash_tips, debit, credit, bebidas)
  values (rid, hoy - 1, 1000, 0, 500, 500, 500), (rid, hoy - 2, 1000, 0, 500, 500, 500);

  foto := rid || '/cortes/' || (hoy - 1) || '/' || gen_random_uuid() || '.jpg';
  insert into storage.objects (bucket_id, name, owner_id) values ('caja', foto, maria::text);
  perform set_config('request.jwt.claims', json_build_object('sub', maria, 'role', 'authenticated')::text, true);
  set local role authenticated;
  c1 := public.enviar_corte(rid, hoy - 1, 1000, 0, 500, 500, null, foto);
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.aprobar_corte(c1);
  reset role;
  select bebidas into b from public.sales_days where restaurant_id = rid and day = hoy - 1;
  if b is distinct from 500 then raise exception 'se borraron las bebidas del dueño: %', b; end if;

  -- 2. El corte trae una venta menor que las bebidas guardadas: quedan vacías en vez de romper la regla.
  foto := rid || '/cortes/' || (hoy - 2) || '/' || gen_random_uuid() || '.jpg';
  insert into storage.objects (bucket_id, name, owner_id) values ('caja', foto, maria::text);
  perform set_config('request.jwt.claims', json_build_object('sub', maria, 'role', 'authenticated')::text, true);
  set local role authenticated;
  c1 := public.enviar_corte(rid, hoy - 2, 100, 0, 100, 100, null, foto);
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.aprobar_corte(c1);
  reset role;
  select bebidas into b from public.sales_days where restaurant_id = rid and day = hoy - 2;
  if b is not null then raise exception 'bebidas mayores que la venta: %', b; end if;

  -- 3. El corte trae bebidas: mandan las del corte.
  update public.cortes set estado = 'pendiente' where id = c1;
  update public.cortes set bebidas = 50 where id = c1;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.aprobar_corte(c1);
  reset role;
  select bebidas into b from public.sales_days where restaurant_id = rid and day = hoy - 2;
  if b is distinct from 50 then raise exception 'no tomó las bebidas del corte: %', b; end if;

  raise exception 'OK: 0049 bebidas al aprobar';
end;
$$;
