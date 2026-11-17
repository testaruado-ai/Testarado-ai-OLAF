-- Prueba de 0019 pantalla del QR. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, despues de aplicar 0019. Usa a Andrés (dueño) y Cristian (jefe) de 'olaf'.
do $$
declare
  rid uuid;
  andres uuid;
  cristian uuid;
  tok text;
  r record;
  resumen text := '';
begin
  select x.id into rid from public.restaurants x where x.slug = 'olaf';
  select m.user_id into andres from public.memberships m where m.restaurant_id = rid and m.username = 'andres';
  select m.user_id into cristian from public.memberships m where m.restaurant_id = rid and m.username = 'cristian';
  if (rid is not null and andres is not null and cristian is not null) is not true then raise exception 'faltan datos demo'; end if;

  -- 1. El jefe no crea pantalla ni pide el codigo.
  perform set_config('request.jwt.claims', json_build_object('sub', cristian, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.crear_pantalla_qr(rid);
    raise exception 'el jefe creo pantalla';
  exception when others then
    if sqlerrm <> 'Solo el dueño muestra el código' then raise; end if;
  end;
  begin
    perform public.qr_asistencia(rid);
    raise exception 'el jefe pidio el codigo';
  exception when others then
    if sqlerrm <> 'Solo el dueño muestra el código' then raise; end if;
  end;
  reset role;
  resumen := resumen || 'jefe no; ';

  -- 2. El dueño crea el permiso.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  tok := public.crear_pantalla_qr(rid);
  if tok !~ '^[0-9a-f]{48}$' then raise exception 'permiso con forma rara'; end if;
  reset role;
  resumen := resumen || 'dueño crea; ';

  -- 3. Sin sesion (anon): con el permiso da el codigo; sin el permiso, nada.
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  set local role anon;
  select * into r from public.qr_de_pantalla(tok);
  if r.codigo !~ '^[0-9a-f]{12}$' or r.vence <= now() or r.zona is null then raise exception 'codigo raro: %', row_to_json(r); end if;
  begin
    perform public.qr_de_pantalla(repeat('a', 48));
    raise exception 'un permiso falso dio codigo';
  exception when others then
    if sqlerrm <> 'Pantalla no válida' then raise; end if;
  end;
  begin
    perform public.crear_pantalla_qr(rid);
    raise exception 'anon creo pantalla';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from private.pantallas_qr;
    raise exception 'anon leyo los permisos';
  exception when insufficient_privilege then null;
  end;
  resumen := resumen || 'pantalla sin sesion; ';

  reset role;

  -- 4. Al salir (con la sesion del dueño, desde 0020) se cierra el permiso y deja de servir.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.cerrar_pantalla_qr(tok);
  reset role;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  set local role anon;
  begin
    perform public.qr_de_pantalla(tok);
    raise exception 'un permiso cerrado dio codigo';
  exception when others then
    if sqlerrm <> 'Pantalla no válida' then raise; end if;
  end;
  reset role;
  resumen := resumen || 'cerrar';

  raise exception 'OK: %', resumen;
end $$;
