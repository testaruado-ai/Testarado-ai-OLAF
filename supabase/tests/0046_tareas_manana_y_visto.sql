-- Prueba de 0046. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Andrés (dueño) le asigna a Edras (cocina) una extra para mañana: el aviso abre área y día,
-- el dueño ve aviso.enviado y luego aviso.visto cuando Edras lo abre; Edras no recibe `aviso`.
do $$
declare
  rid uuid;
  andres uuid;
  edras uuid;
  edras_staff uuid;
  v_hoy date;
  v_id uuid;
  v_url text;
  x jsonb;
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select user_id into andres from public.memberships where restaurant_id = rid and username = 'andres';
  select s.id, s.user_id into edras_staff, edras from public.staff s where s.restaurant_id = rid and s.name = 'Edras' and s.active;
  if (rid is not null and andres is not null and edras is not null) is not true then raise exception 'faltan datos demo'; end if;
  v_hoy := private.dia_laboral(now(), 'America/Mexico_City');

  -- 1. Asignar para mañana: la url abre cocina y ese día.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_id := public.asignar_extra(rid, edras_staff, v_hoy + 1, 'Prueba 0046');
  reset role;
  select n.url into v_url from public.notificaciones n where n.clave = 'tarea:' || v_id;
  if v_url is distinct from '/olaf/tareas?area=cocina&dia=' || (v_hoy + 1) then raise exception 'url: %', v_url; end if;

  -- 2. El dueño ve el aviso enviado y sin ver.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select e into x from jsonb_array_elements(public.tareas_del_dia(rid, 'cocina', v_hoy + 1)->'extras') e where e->>'id' = v_id::text;
  reset role;
  if (x->'aviso'->>'enviado') is null or (x->'aviso'->'visto') <> 'null'::jsonb then raise exception 'aviso sin ver: %', x->'aviso'; end if;

  -- 3. Edras abre el aviso; a Edras no le llega `aviso`.
  perform set_config('request.jwt.claims', json_build_object('sub', edras, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.notificaciones set read_at = now() where clave = 'tarea:' || v_id;
  select e into x from jsonb_array_elements(public.tareas_del_dia(rid, 'cocina', v_hoy + 1)->'extras') e where e->>'id' = v_id::text;
  reset role;
  if x is null then raise exception 'Edras no ve su extra de mañana'; end if;
  if (x->'aviso') <> 'null'::jsonb then raise exception 'Edras recibe aviso: %', x->'aviso'; end if;

  -- 4. Ahora el dueño lo ve visto.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select e into x from jsonb_array_elements(public.tareas_del_dia(rid, 'cocina', v_hoy + 1)->'extras') e where e->>'id' = v_id::text;
  reset role;
  if (x->'aviso'->>'visto') is null then raise exception 'no sale visto: %', x->'aviso'; end if;

  raise exception 'OK: url con área y día, enviado, visto y solo para el dueño';
end;
$$;
