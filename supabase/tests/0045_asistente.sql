-- Prueba de 0045. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, después de aplicar 0045.
-- Usa a Andrés (dueño) y a Paco (jefe) del restaurante 'olaf', buscados por username.
do $$
declare
  rid uuid;
  andres uuid;
  paco uuid;
  m uuid;
  n int;
  i int;
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select user_id into andres from public.memberships where restaurant_id = rid and username = 'andres';
  select user_id into paco from public.memberships where restaurant_id = rid and username = 'paco';
  if (rid is not null and andres is not null and paco is not null) is not true then
    raise exception 'faltan datos demo';
  end if;

  -- 1. El dueño inserta, ve y actualiza lo suyo. Los checks rechazan valores inválidos.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.asistente_mensajes (restaurant_id, de, texto) values (rid, 'accion', 'Prueba 0045') returning id into m;
  select count(*) into n from public.asistente_mensajes where id = m;
  if n <> 1 then raise exception 'el dueño no ve su mensaje'; end if;
  update public.asistente_mensajes set estado = 'pendiente' where id = m;
  update public.asistente_mensajes set estado = 'hecha' where id = m and estado = 'pendiente';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'el dueño no pudo apartar su propuesta'; end if;
  insert into public.asistente_notas (restaurant_id, texto) values (rid, 'Prueba 0045');
  begin
    insert into public.asistente_mensajes (restaurant_id, de, texto) values (rid, 'otro', 'x');
    raise exception 'el check de "de" dejó pasar un valor inválido';
  exception when check_violation then null;
  end;
  begin
    insert into public.asistente_notas (restaurant_id, texto) values (rid, repeat('x', 201));
    raise exception 'el check dejó pasar una nota de 201';
  exception when check_violation then null;
  end;
  reset role;

  -- 2. Un jefe del mismo restaurante no ve nada ni puede insertar.
  perform set_config('request.jwt.claims', json_build_object('sub', paco, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.asistente_mensajes where restaurant_id = rid;
  if n <> 0 then raise exception 'el jefe ve % mensajes', n; end if;
  select count(*) into n from public.asistente_notas where restaurant_id = rid;
  if n <> 0 then raise exception 'el jefe ve % notas', n; end if;
  begin
    insert into public.asistente_mensajes (restaurant_id, de, texto) values (rid, 'andres', 'x');
    raise exception 'el jefe pudo insertar';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- 3. Tope de 40 notas por restaurante.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.asistente_notas where restaurant_id = rid;
  for i in n + 1 .. 40 loop
    insert into public.asistente_notas (restaurant_id, texto) values (rid, 'Nota ' || i);
  end loop;
  begin
    insert into public.asistente_notas (restaurant_id, texto) values (rid, 'Nota 41');
    raise exception 'pasó el tope de notas';
  exception when others then
    if sqlerrm <> 'tope de notas' then raise; end if;
  end;
  reset role;

  raise exception 'OK: mensajes y notas con RLS, checks y tope de 40';
end;
$$;
