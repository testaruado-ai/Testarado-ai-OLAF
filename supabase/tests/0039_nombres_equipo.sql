-- Prueba de 0039 nombres del equipo. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
do $$
declare rid uuid; jefe uuid; n_total int; n int; otro uuid := gen_random_uuid(); resumen text := '';
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select user_id into jefe from public.memberships where restaurant_id = rid and role = 'jefe' limit 1;
  select count(*) into n_total from public.memberships where restaurant_id = rid;
  perform set_config('request.jwt.claims', json_build_object('sub', jefe, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.memberships where restaurant_id = rid;
  resumen := resumen || 'el jefe lee ' || n || ' filas de memberships; ';
  select count(*) into n from public.nombres_equipo(rid) where nombre <> '';
  if n <> n_total then raise exception 'el jefe ve % de % nombres', n, n_total; end if;
  resumen := resumen || 'con la función ve ' || n || ' nombres; ';
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', otro, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.nombres_equipo(rid);
  if n <> 0 then raise exception 'alguien de fuera ve % nombres', n; end if;
  reset role;
  resumen := resumen || 'alguien de fuera no ve nada; ';
  begin
    set local role anon;
    perform public.nombres_equipo(rid);
    raise exception 'anon pudo llamarla';
  exception when insufficient_privilege then reset role;
  end;
  resumen := resumen || 'anon no; ';
  raise exception 'OK: %', resumen;
end $$;
