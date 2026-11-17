-- Prueba de 0020. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql despues de aplicar 0020. Usa a Andrés (dueño) de 'olaf'.
do $$
declare
  rid uuid;
  andres uuid;
  tok text;
  resumen text := '';
begin
  select x.id into rid from public.restaurants x where x.slug = 'olaf';
  select m.user_id into andres from public.memberships m where m.restaurant_id = rid and m.username = 'andres';
  if (rid is not null and andres is not null) is not true then raise exception 'faltan datos demo'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  tok := public.crear_pantalla_qr(rid);
  reset role;

  -- 1. anon ya no cierra permisos.
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  set local role anon;
  begin
    perform public.cerrar_pantalla_qr(tok);
    raise exception 'anon cerro un permiso';
  exception when insufficient_privilege then null;
  end;
  perform public.qr_de_pantalla(tok); -- sigue sirviendo
  reset role;
  resumen := resumen || 'anon no cierra; ';

  -- 2. Si quien lo creo deja de ser dueño, el permiso muere.
  update public.memberships set role = 'jefe' where user_id = andres and restaurant_id = rid;
  set local role anon;
  begin
    perform public.qr_de_pantalla(tok);
    raise exception 'el permiso de un ex dueño sigue sirviendo';
  exception when others then
    if sqlerrm <> 'Pantalla no válida' then raise; end if;
  end;
  reset role;
  resumen := resumen || 'ex dueño no';

  raise exception 'OK: %', resumen;
end $$;
