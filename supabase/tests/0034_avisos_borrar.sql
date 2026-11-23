-- Prueba de 0034 avisos borrar. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, después de aplicar 0034. Usa los avisos que ya existen en 'olaf'.
do $$
declare
  rid uuid;
  a public.notificaciones;
  otra public.notificaciones;
  n int;
  resumen text := '';
begin
  select x.id into rid from public.restaurants x where x.slug = 'olaf';
  select * into a from public.notificaciones where restaurant_id = rid order by created_at desc limit 1;
  if a.id is null then raise exception 'sin avisos demo'; end if;
  select * into otra from public.notificaciones where restaurant_id = rid and user_id <> a.user_id limit 1;

  -- 1. Cada quien esconde y recupera (deshacer) el suyo.
  perform set_config('request.jwt.claims', json_build_object('sub', a.user_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.notificaciones set borrada_at = now() where id = a.id;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'no borró el suyo'; end if;
  update public.notificaciones set borrada_at = null where id = a.id;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'no deshizo'; end if;
  resumen := resumen || 'borra y deshace el suyo; ';

  -- 2. No toca avisos de otra persona ni otras columnas.
  if otra.id is not null then
    update public.notificaciones set borrada_at = now() where id = otra.id;
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'borró uno ajeno'; end if;
    resumen := resumen || 'ajeno no; ';
  end if;
  begin
    update public.notificaciones set cuerpo = 'x' where id = a.id;
    raise exception 'cambió el cuerpo';
  exception when others then
    if sqlerrm not like '%permission denied%' then raise; end if;
  end;
  resumen := resumen || 'otras columnas no; ';

  -- 3. Escondido, sigue frenando el mismo aviso (unique user_id, clave): no se vuelve a crear.
  update public.notificaciones set borrada_at = now() where id = a.id;
  reset role;
  insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
  values (a.restaurant_id, a.user_id, a.tipo, a.titulo, a.cuerpo, a.url, a.clave, false)
  on conflict (user_id, clave) do nothing;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'se recreó el aviso borrado'; end if;
  resumen := resumen || 'no se recrea; ';

  raise exception 'OK: %', resumen;
end $$;
