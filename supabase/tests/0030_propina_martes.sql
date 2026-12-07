-- Desde 0063 la nómina se firma sin esperar la propina: los casos de "Podrás firmar cuando se pague tu propina" ya no aplican.
-- Prueba de 0030 propina hasta el martes. Un solo do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, después de aplicar 0030. Usuarios de 'olaf' por memberships.username:
-- andres (dueño), alma (personal, con staff ligado), paco (jefe). Semanas de prueba: 2026-01-05 y 2026-01-12 (lunes).
do $$
declare
  rid uuid;
  andres uuid;
  alma uuid;
  paco uuid;
  sid uuid;
  nombre text;
  w1 date := date '2026-01-05';
  w2 date := date '2026-01-12';
  inicio timestamptz := now();
  p1 uuid;
  p2 uuid;
  n int;
  r record;
  resumen text := '';
begin
  select x.id into rid from public.restaurants x where x.slug = 'olaf';
  select m.user_id into andres from public.memberships m where m.restaurant_id = rid and m.username = 'andres';
  select m.user_id into alma from public.memberships m where m.restaurant_id = rid and m.username = 'alma';
  select m.user_id into paco from public.memberships m where m.restaurant_id = rid and m.username = 'paco';
  select s.id, s.name || ' Prueba' into sid, nombre from public.staff s where s.restaurant_id = rid and s.user_id = alma;
  if (rid is not null and andres is not null and alma is not null and paco is not null and sid is not null) is not true then
    raise exception 'faltan datos demo';
  end if;
  if extract(isodow from w1) <> 1 or extract(isodow from w2) <> 1 then raise exception 'las semanas deben ser lunes'; end if;
  delete from public.week_payments where restaurant_id = rid and staff_id = sid and week in (w1, w2);

  -- 0. Backfill: nada pagado antes quedó sin propina_paid_at.
  select count(*) into n from public.week_payments where propina_paid_at is null and paid_at < inicio;
  if n <> 0 then raise exception 'backfill: % filas', n; end if;
  resumen := resumen || 'backfill; ';

  -- 1. Andres paga la nómina (sin propina pagada): alma recibe "nómina en tu buzón".
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina, bolsa, puntos_total)
  values (rid, w1, sid, 6, 6, 1000, 300, 5000, 50) returning id into p1;
  reset role;
  select count(*) into n from public.notificaciones x
  where x.user_id = alma and x.tipo = 'recibo_listo' and x.clave = 'recibo:' || p1 and x.push
    and x.cuerpo = 'Tu nómina de ' || private.semana_texto(w1) || ' ya está en tu buzón.';
  if n <> 1 then raise exception 'aviso nomina: %', n; end if;
  resumen := resumen || 'aviso nomina; ';

  -- 2. Alma: no ve propina, bolsa ni puntos_total; no lee la tabla; no puede firmar.
  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.mis_recibos() m where m.week = w1;
  select count(*) into n from public.week_payments;
  reset role;
  if (r.id = p1 and r.propina is null and r.bolsa is null and r.puntos_total is null and r.propina_pagada = false and r.nomina = 1000) is not true then
    raise exception 'mis_recibos sin propina: %', row_to_json(r);
  end if;
  if n <> 0 then raise exception 'alma lee week_payments: %', n; end if;
  set local role authenticated;
  begin
    perform * from public.firmar_recibo(p1, nombre);
    reset role;
    raise exception 'alma firmó sin propina';
  exception when others then
    reset role;
    if sqlerrm <> 'Podrás firmar cuando se pague tu propina' then raise exception 'firma sin propina: %', sqlerrm; end if;
  end;
  resumen := resumen || 'alma sin propina; ';

  -- 3. Paco (jefe) no puede pagar la propina: 0 filas.
  perform set_config('request.jwt.claims', json_build_object('sub', paco, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.week_payments set propina_paid_at = now() where id = p1;
  get diagnostics n = row_count;
  reset role;
  if n <> 0 then raise exception 'paco actualizó: %', n; end if;
  resumen := resumen || 'paco; ';

  -- 4. Andres: no puede tocar nomina (permiso denegado); sí puede pagar la propina y alma recibe el aviso.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    update public.week_payments set nomina = 1 where id = p1;
    reset role;
    raise exception 'andres cambió nomina';
  exception when insufficient_privilege then
    reset role;
  end;
  set local role authenticated;
  update public.week_payments set propina = 320, propina_paid_at = now() where id = p1;
  get diagnostics n = row_count;
  reset role;
  if n <> 1 then raise exception 'andres paga propina: % filas', n; end if;
  select count(*) into n from public.notificaciones x
  where x.user_id = alma and x.tipo = 'propina_lista' and x.clave = 'propina:' || p1 and x.push
    and x.titulo = 'Nómina' and x.cuerpo = 'Ya puedes ver tu propina de ' || private.semana_texto(w1) || ' y firmar tu recibo.';
  if n <> 1 then raise exception 'aviso propina: %', n; end if;
  resumen := resumen || 'andres paga; ';

  -- 5. Alma ya ve la propina y firma.
  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.mis_recibos() m where m.week = w1;
  reset role;
  if (r.propina = 320 and r.bolsa = 5000 and r.puntos_total = 50 and r.propina_pagada = true) is not true then
    raise exception 'mis_recibos con propina: %', row_to_json(r);
  end if;
  set local role authenticated;
  perform * from public.firmar_recibo(p1, nombre);
  reset role;
  if (select signed_at from public.week_payments where id = p1) is null then raise exception 'no quedó firmado'; end if;
  resumen := resumen || 'alma firma; ';

  -- 6. Recibo firmado: andres ya no puede quitarle la propina pagada.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    update public.week_payments set propina_paid_at = null where id = p1;
    get diagnostics n = row_count;
    reset role;
    if n <> 0 then raise exception 'andres quitó propina de recibo firmado'; end if;
  exception when others then
    reset role;
    if sqlerrm not like '%firmado%' and sqlerrm not like 'andres quitó%' then raise exception 'quitar propina firmada: %', sqlerrm; end if;
    if sqlerrm like 'andres quitó%' then raise; end if;
  end;
  if (select propina_paid_at from public.week_payments where id = p1) is null then raise exception 'propina_paid_at borrada'; end if;
  resumen := resumen || 'firmado fijo; ';

  -- 7. Propina 0 ya pagada al insertar (alma, otra semana): el aviso es el de siempre.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina, propina_paid_at)
  values (rid, w2, sid, 6, 0, 1000, 0, now()) returning id into p2;
  reset role;
  select count(*) into n from public.notificaciones x
  where x.user_id = alma and x.tipo = 'recibo_listo' and x.clave = 'recibo:' || p2
    and x.cuerpo = 'Tu recibo de ' || private.semana_texto(w2) || ' está listo para firmar.'
    and x.cuerpo like '%está listo para firmar%';
  if n <> 1 then raise exception 'aviso propina 0: %', n; end if;
  resumen := resumen || 'propina 0; ';

  -- 8. Propina 0 sin propina_paid_at: el trigger la da por pagada.
  delete from public.week_payments where id = p2;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina)
  values (rid, w2, sid, 6, 0, 1000, 0) returning id into p2;
  reset role;
  if (select propina_paid_at from public.week_payments where id = p2) is null then raise exception 'propina 0 sin pagar'; end if;
  resumen := resumen || 'propina 0 trigger; ';

  raise exception 'OK: 0030 (%)', resumen;
end;
$$;
