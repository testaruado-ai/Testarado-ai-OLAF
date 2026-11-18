-- Prueba de 0025 ajustes de tareas. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, despues de aplicar 0025. No sale nada por HTTP: el resumen encola el push (0021),
-- pero el raise final lo deshace.
-- Usa de 'olaf': Andres (dueno, sin persona), Paco (jefe de cocina) y una cuenta de personal de cocina.
-- Marcar solo se puede hoy (se deshace); el corte de las quitadas usa un dia de 2027.
-- Sin assert: "if (...) is not true" tambien falla con null.
do $$
declare
  rid uuid;
  tz text;
  hoy date;
  andres uuid;
  paco uuid;
  paco_staff uuid;
  coc uuid;
  coc_staff uuid;
  t_foto uuid;
  t_en_d uuid;
  t_despues uuid;
  ruta text;
  j jsonb;
  o jsonb;
  rec record;
  n int;
  n_esp int;
  d date := '2027-03-10';  -- miercoles
  resumen text := '';
begin
  select x.id, coalesce(x.settings->>'timezone', 'America/Mexico_City') into rid, tz from public.restaurants x where x.slug = 'olaf';
  select m.user_id into andres from public.memberships m where m.restaurant_id = rid and m.username = 'andres' and m.role = 'dueno';
  select m.user_id into paco from public.memberships m where m.restaurant_id = rid and m.username = 'paco' and m.role = 'jefe';
  select s.id into paco_staff from public.staff s where s.restaurant_id = rid and s.user_id = paco and s.area = 'cocina' and s.active;
  select m.user_id, s.id into coc, coc_staff
  from public.memberships m join public.staff s on s.user_id = m.user_id and s.restaurant_id = m.restaurant_id
  where m.restaurant_id = rid and m.role = 'personal' and s.area = 'cocina' and s.active order by m.username limit 1;
  if (rid is not null and andres is not null and paco is not null and paco_staff is not null and coc is not null
      and exists (select 1 from public.restaurants x where x.id = rid and 'tareas' = any(x.modules))) is not true then
    raise exception 'faltan datos demo';
  end if;
  hoy := private.dia_laboral(now(), tz);

  -- Arranque limpio: sin turnos de 2027, sin extras ni avisos de Tareas.
  delete from public.shifts where restaurant_id = rid and day between '2027-01-01' and '2027-12-31';
  delete from public.task_extras where restaurant_id = rid;
  delete from public.notificaciones where restaurant_id = rid and tipo in ('tarea', 'aviso_area', 'tarea_al_area', 'resumen_tareas');

  -- 1. mi_persona_tareas: el personal y Paco reciben su persona y su area; Andres (sin persona) null; anon no la ejecuta.
  perform set_config('request.jwt.claims', json_build_object('sub', coc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.mi_persona_tareas(rid);
  if (j->>'staff_id' = coc_staff::text and j->>'area' = 'cocina') is not true then raise exception 'persona del personal: %', j; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', paco, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.mi_persona_tareas(rid);
  if (j->>'staff_id' = paco_staff::text and j->>'area' = 'cocina') is not true then raise exception 'persona de Paco: %', j; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.mi_persona_tareas(rid);
  if j is not null then raise exception 'el dueño sin persona recibio: %', j; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  set local role anon;
  begin
    perform public.mi_persona_tareas(rid);
    raise exception 'anon ejecuto mi_persona_tareas';
  exception when insufficient_privilege then null;
  end;
  reset role;
  resumen := resumen || 'mi persona; ';

  -- 2. Foto: sin fila en storage no marca; con la fila de otra cuenta no; con la suya si.
  insert into public.task_templates (restaurant_id, area, momento, texto, orden, pide_foto)
  values (rid, 'cocina', 'limpieza', 'Prueba foto 0025', 1, true) returning id into t_foto;
  ruta := rid || '/cocina/' || to_char(hoy, 'YYYY-MM-DD') || '/' || gen_random_uuid() || '.jpg';
  perform set_config('request.jwt.claims', json_build_object('sub', coc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.marcar_tarea(t_foto, hoy, true, ruta);
    raise exception 'marco con una foto que no existe';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'foto sin fila: %', sqlerrm; end if;
  end;
  reset role;
  insert into storage.objects (bucket_id, name, owner_id) values ('tareas', ruta, paco::text);
  set local role authenticated;
  begin
    perform public.marcar_tarea(t_foto, hoy, true, ruta);
    raise exception 'marco con la foto de otra cuenta';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'foto ajena: %', sqlerrm; end if;
  end;
  reset role;
  update storage.objects set owner_id = coc::text where bucket_id = 'tareas' and name = ruta;
  set local role authenticated;
  o := public.marcar_tarea(t_foto, hoy, true, ruta);
  if (o ? 'foto_borrar' and o->>'foto_borrar' is null) is not true then raise exception 'marcar con su foto: %', o; end if;
  j := public.tareas_del_dia(rid, 'cocina');
  o := (select t from jsonb_array_elements(j->'momentos') m, jsonb_array_elements(m->'tareas') t where t->>'id' = t_foto::text);
  if (o->'hecha'->>'foto' = ruta) is not true then raise exception 'foto guardada: %', o; end if;
  reset role;
  resumen := resumen || 'foto en storage; ';

  -- 3. Corte de las quitadas: una quitada durante un dia no sale en ese dia ni cuenta en su resumen; una quitada despues si.
  -- Lista: hace 3 dias (un dia pasado, donde 0024 usaba el inicio del dia). Ambas ya existian hace 10 dias.
  insert into public.task_templates (restaurant_id, area, momento, texto, orden, activa, desactivada_at, created_at)
  values (rid, 'cocina', 'apertura', 'Prueba quitada en el dia', 1, false, (hoy - 3 + time '15:00') at time zone tz,
          now() - interval '10 days')
  returning id into t_en_d;
  insert into public.task_templates (restaurant_id, area, momento, texto, orden, activa, desactivada_at, created_at)
  values (rid, 'cocina', 'apertura', 'Prueba quitada despues', 1, false, (hoy - 2 + time '08:00') at time zone tz,
          now() - interval '10 days')
  returning id into t_despues;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.tareas_del_dia(rid, 'cocina', hoy - 3);
  select count(*) into n from jsonb_array_elements(j->'momentos') m, jsonb_array_elements(m->'tareas') t where t->>'id' = t_en_d::text;
  if n <> 0 then raise exception 'sale en el dia una tarea quitada durante ese dia: %', j->'momentos'; end if;
  o := (select t from jsonb_array_elements(j->'momentos') m, jsonb_array_elements(m->'tareas') t where t->>'id' = t_despues::text);
  if (o->>'texto' = 'Prueba quitada despues' and o->'hecha' = 'null'::jsonb) is not true then
    raise exception 'no sale una tarea quitada despues del dia: %', j->'momentos';
  end if;
  reset role;
  -- Resumen de d (2027, solo cocina tiene turno): las mismas dos, quitadas el dia d a las 15:00 y el dia siguiente a las 08:00.
  -- Cuentan las activas de cocina (ninguna marcada en d) mas la quitada despues.
  update public.task_templates set desactivada_at = (d + time '15:00') at time zone tz where id = t_en_d;
  update public.task_templates set desactivada_at = (d + 1 + time '08:00') at time zone tz where id = t_despues;
  insert into public.shifts (restaurant_id, staff_id, day, starts_at) values (rid, coc_staff, d, '09:00');
  select count(*) + 1 into n_esp from public.task_templates t where t.restaurant_id = rid and t.area = 'cocina' and t.activa;
  perform private.recordatorios_tareas((d + 1 + time '10:05') at time zone tz);
  select * into rec from public.notificaciones nt where nt.user_id = andres and nt.tipo = 'resumen_tareas';
  if (rec.cuerpo = 'Cocina: ' || n_esp || ' sin hacer') is not true then
    raise exception 'resumen de d: % (esperado Cocina: % sin hacer)', rec.cuerpo, n_esp;
  end if;
  resumen := resumen || 'corte de quitadas';

  raise exception 'OK: %', resumen;
end $$;
