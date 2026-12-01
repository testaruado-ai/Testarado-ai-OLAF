-- Prueba de 0053. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Usuarios de 'olaf': edras (personal de cocina), alma (personal).
-- 1. Se firma sin escribir nombre: signed_name queda con el nombre del personal.
-- 2. Siguen las reglas: firma propia y subida por él, propina pagada, una sola vez, solo su recibo.
do $$
declare
  rid uuid; edras uuid; edras_staff uuid; alma uuid; rec uuid; firma text; ajena text; r record;
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select user_id into alma from public.memberships where restaurant_id = rid and username = 'alma';
  select s.id, s.user_id into edras_staff, edras from public.staff s where s.restaurant_id = rid and s.name = 'Edraz' and s.active;
  if (rid is not null and edras is not null and alma is not null) is not true then raise exception 'faltan datos demo'; end if;

  delete from public.week_payments where restaurant_id = rid and staff_id = edras_staff and week = date '2026-01-05';
  insert into public.week_payments (restaurant_id, staff_id, week, dias, puntos, nomina, propina, sueldo_mensual, pago_fijo, propina_paid_at)
  values (rid, edras_staff, date '2026-01-05', 6, 6, 3000, 500, 14000, false, now())
  returning id into rec;
  firma := rid || '/' || edras || '/' || gen_random_uuid() || '.png';
  ajena := rid || '/' || alma || '/' || gen_random_uuid() || '.png';
  insert into storage.objects (bucket_id, name, owner_id) values ('firmas', firma, edras::text), ('firmas', ajena, alma::text);

  -- Alma no firma el recibo de Edraz.
  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.firmar_recibo(rec, '', ajena);
    raise exception 'firmó un recibo ajeno';
  exception when raise_exception then
    if sqlerrm <> 'Ese recibo no es tuyo' then raise; end if;
  end;
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', edras, 'role', 'authenticated')::text, true);
  set local role authenticated;
  -- Sin firma, o con la de otra persona: no.
  begin
    perform * from public.firmar_recibo(rec, '', null);
    raise exception 'firmó sin firma';
  exception when raise_exception then
    if sqlerrm <> 'Dibuja tu firma' then raise; end if;
  end;
  begin
    perform * from public.firmar_recibo(rec, '', ajena);
    raise exception 'firmó con una firma ajena';
  exception when raise_exception then
    if sqlerrm <> 'Dibuja tu firma' then raise; end if;
  end;
  -- 1. Sin nombre (vacío o cualquier texto): firma y guarda su nombre.
  select * into r from public.firmar_recibo(rec, '', firma);
  if r.signed_name is distinct from 'Edraz' then raise exception 'signed_name: %', r.signed_name; end if;
  begin
    perform * from public.firmar_recibo(rec, '', firma);
    raise exception 'firmó dos veces';
  exception when raise_exception then
    if sqlerrm <> 'Ese recibo ya está firmado' then raise; end if;
  end;
  reset role;

  raise exception 'OK: se firma solo con la firma dibujada y signed_name es el nombre del personal';
end;
$$;
