-- Prueba de 0047. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Andrés le asigna a Edras una extra para hoy; Edras la marca: a Andrés le llega "Edras hizo: …" una sola vez.
do $$
declare
  rid uuid; andres uuid; edras uuid; edras_staff uuid; v_hoy date; v_id uuid; n int; r record;
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select user_id into andres from public.memberships where restaurant_id = rid and username = 'andres';
  select s.id, s.user_id into edras_staff, edras from public.staff s where s.restaurant_id = rid and s.name = 'Edras' and s.active;
  if (rid is not null and andres is not null and edras is not null) is not true then raise exception 'faltan datos demo'; end if;
  v_hoy := private.dia_laboral(now(), 'America/Mexico_City');

  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_id := public.asignar_extra(rid, edras_staff, v_hoy, 'Prueba 0047');
  reset role;

  -- Edras la marca, la desmarca y la vuelve a marcar.
  perform set_config('request.jwt.claims', json_build_object('sub', edras, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.marcar_extra(v_id, v_hoy, true);
  perform public.marcar_extra(v_id, v_hoy, false);
  perform public.marcar_extra(v_id, v_hoy, true);
  reset role;

  select count(*) into n from public.notificaciones where user_id = andres and clave = 'hecha:' || v_id;
  if n <> 1 then raise exception 'avisos al dueño: %', n; end if;
  select titulo, cuerpo, url into r from public.notificaciones where user_id = andres and clave = 'hecha:' || v_id;
  if r.titulo <> 'Tarea hecha' or r.cuerpo <> 'Edras hizo: Prueba 0047' or r.url <> '/olaf/tareas?area=cocina&dia=' || v_hoy then
    raise exception 'aviso: % / % / %', r.titulo, r.cuerpo, r.url;
  end if;

  -- Si la marca quien la asignó, no se avisa a sí mismo.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_id := public.asignar_extra(rid, edras_staff, v_hoy, 'Prueba 0047 b');
  perform public.marcar_extra(v_id, v_hoy, true);
  reset role;
  select count(*) into n from public.notificaciones where user_id = andres and clave = 'hecha:' || v_id;
  if n <> 0 then raise exception 'se avisó a sí mismo'; end if;

  raise exception 'OK: un aviso "Edras hizo: …" con área y día, sin repetir ni avisarse a sí mismo';
end;
$$;
