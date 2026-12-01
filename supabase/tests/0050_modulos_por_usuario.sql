-- Prueba de 0050. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Usuarios de 'olaf': andres (dueño), paco (jefe), edras (personal de cocina).
do $$
declare
  rid uuid; andres uuid; paco uuid; edras uuid; v text[];
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select user_id into andres from public.memberships where restaurant_id = rid and username = 'andres';
  select user_id into paco from public.memberships where restaurant_id = rid and username = 'paco' and role = 'jefe';
  select s.user_id into edras from public.staff s where s.restaurant_id = rid and s.name = 'Edraz' and s.active;
  if (rid is not null and andres is not null and paco is not null and edras is not null) is not true then
    raise exception 'faltan datos demo';
  end if;
  if (select modulos from public.memberships where restaurant_id = rid and user_id = paco) is not null then
    raise exception 'paco ya tenía secciones elegidas';
  end if;

  -- 1. Andrés le quita secciones a Paco y luego se las regresa (null = lo de su rol).
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.guardar_modulos(rid, paco, array['inicio', 'pedido']);
  reset role;
  select modulos into v from public.memberships where restaurant_id = rid and user_id = paco;
  if v is distinct from array['inicio', 'pedido'] then raise exception 'no guardó la lista: %', v; end if;
  set local role authenticated;
  perform public.guardar_modulos(rid, paco, null);
  reset role;
  select modulos into v from public.memberships where restaurant_id = rid and user_id = paco;
  if v is not null then raise exception 'no regresó a null: %', v; end if;

  -- 2. Al dueño no se le eligen secciones (ni él mismo).
  set local role authenticated;
  begin
    perform public.guardar_modulos(rid, andres, array['inicio']);
    raise exception 'le eligió secciones a un dueño';
  exception when raise_exception then
    if sqlerrm <> 'A ese usuario no se le pueden elegir secciones' then raise; end if;
  end;
  reset role;

  -- 3. Paco (jefe) no puede elegir las de Edraz.
  perform set_config('request.jwt.claims', json_build_object('sub', paco, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.guardar_modulos(rid, edras, array['inicio']);
    raise exception 'un jefe eligió secciones';
  exception when raise_exception then
    if sqlerrm <> 'Solo el dueño elige las secciones' then raise; end if;
  end;
  reset role;

  -- 4. Edraz no se devuelve secciones escribiendo directo en memberships.
  update public.memberships set modulos = array['inicio'] where restaurant_id = rid and user_id = edras;
  perform set_config('request.jwt.claims', json_build_object('sub', edras, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    update public.memberships set modulos = null where restaurant_id = rid and user_id = edras;
  exception when insufficient_privilege then null;
  end;
  reset role;
  select modulos into v from public.memberships where restaurant_id = rid and user_id = edras;
  if v is distinct from array['inicio'] then raise exception 'el personal cambió sus secciones: %', v; end if;

  raise exception 'OK: solo el dueño elige secciones de jefes y personal; null = lo de su rol; nadie más las cambia';
end;
$$;
