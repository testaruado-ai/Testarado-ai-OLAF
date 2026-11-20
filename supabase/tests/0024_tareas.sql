-- Prueba de 0024 tareas. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, despues de aplicar 0024 (y 0025). No sale nada por HTTP: los avisos con push encolan la llamada (0021), pero el raise final la deshace.
-- Usa de 'olaf': Andres (dueno), Paco (jefe de cocina), una cuenta de personal de cocina, una de personal de loza
-- y una persona de cocina sin cuenta. Marcar solo se puede hoy (se deshace); las extras al area y el resumen usan dias de 2027.
-- Sin assert: "if (...) is not true" tambien falla con null.
do $$
declare
  rid uuid;
  tz text;
  hoy date;
  andres uuid;
  andres_nombre text;
  paco uuid;
  paco_staff uuid;
  coc uuid;
  coc_staff uuid;
  coc_nombre text;
  loz uuid;
  loz_staff uuid;
  sin_cuenta uuid;
  t_ap uuid;
  t_ci uuid;
  t_foto uuid;
  e_hoy uuid;
  e_paco uuid;
  e_coc uuid;
  ruta text;
  momentos text[];
  j jsonb;
  o jsonb;
  rec record;
  n int;
  n_esp int;
  n_esp2 int;
  -- Miercoles de 2027: d_a extras al area, d_r resumen con turnos, d_n resumen sin turnos.
  d_a date := '2027-03-03';
  d_r date := '2027-03-10';
  d_n date := '2027-03-17';
  resumen text := '';
begin
  select x.id, coalesce(x.settings->>'timezone', 'America/Mexico_City') into rid, tz from public.restaurants x where x.slug = 'olaf';
  select m.user_id, m.display_name into andres, andres_nombre
  from public.memberships m where m.restaurant_id = rid and m.username = 'andres' and m.role = 'dueno';
  select m.user_id into paco from public.memberships m where m.restaurant_id = rid and m.username = 'paco' and m.role = 'jefe';
  select s.id into paco_staff from public.staff s where s.restaurant_id = rid and s.user_id = paco and s.area = 'cocina' and s.active;
  select m.user_id, s.id, s.name into coc, coc_staff, coc_nombre
  from public.memberships m join public.staff s on s.user_id = m.user_id and s.restaurant_id = m.restaurant_id
  where m.restaurant_id = rid and m.role = 'personal' and s.area = 'cocina' and s.active order by m.username limit 1;
  select m.user_id, s.id into loz, loz_staff
  from public.memberships m join public.staff s on s.user_id = m.user_id and s.restaurant_id = m.restaurant_id
  where m.restaurant_id = rid and m.role = 'personal' and s.area = 'loza' and s.active order by m.username limit 1;
  select s.id into sin_cuenta from public.staff s
  where s.restaurant_id = rid and s.area = 'cocina' and s.active and s.user_id is null order by s.name limit 1;
  if (rid is not null and andres is not null and andres_nombre is not null and paco is not null and paco_staff is not null and coc is not null
      and loz is not null and sin_cuenta is not null
      and exists (select 1 from public.restaurants x where x.id = rid and 'tareas' = any(x.modules))) is not true then
    raise exception 'faltan datos demo';
  end if;
  hoy := private.dia_laboral(now(), tz);

  -- Arranque limpio: sin turnos de 2027, sin extras ni avisos de Tareas.
  delete from public.shifts where restaurant_id = rid and day between '2027-01-01' and '2027-12-31';
  delete from public.task_extras where restaurant_id = rid;
  delete from public.notificaciones where restaurant_id = rid and tipo in ('tarea', 'aviso_area', 'tarea_al_area', 'resumen_tareas');

  -- 1. Machote: el personal no agrega ni cambia; el dueño si. Se crean en desorden de momento a proposito.
  perform set_config('request.jwt.claims', json_build_object('sub', coc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.task_templates (restaurant_id, area, momento, texto) values (rid, 'cocina', 'apertura', 'Prueba personal');
    raise exception 'el personal agrego una tarea al machote';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.task_checks;
    raise exception 'el personal leyo task_checks directo';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.task_extras;
    raise exception 'el personal leyo task_extras directo';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.task_templates (restaurant_id, area, momento, texto, orden) values (rid, 'cocina', 'cierre', 'Prueba cierre', 1)
  returning id into t_ci;
  insert into public.task_templates (restaurant_id, area, momento, texto, orden) values (rid, 'cocina', 'apertura', 'Prueba apertura', 1)
  returning id into t_ap;
  insert into public.task_templates (restaurant_id, area, momento, texto, orden, pide_foto)
  values (rid, 'cocina', 'limpieza', 'Prueba foto', 1, true) returning id into t_foto;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', coc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.task_templates set texto = 'Cambio del personal' where id = t_ci;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'el personal cambio el machote'; end if;
  -- Ni el dueño cambia el area de una tarea ya creada (no hay grant de esa columna).
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    update public.task_templates set area = 'sala' where id = t_ci;
    raise exception 'el dueño cambio el area de una tarea';
  exception when insufficient_privilege then null;
  end;
  resumen := resumen || 'machote; ';

  -- 2. Lectura: loza no ve cocina; el personal de cocina ve su area con los momentos en orden.
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', loz, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.tareas_del_dia(rid, 'cocina');
    raise exception 'loza leyo cocina';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'loza lee cocina: %', sqlerrm; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', coc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.tareas_del_dia(rid, 'cocina');
  if (j->>'area' = 'cocina' and (j->>'day')::date = hoy and (j->>'hoy')::date = hoy
      and (j->>'dueno')::boolean = false and (j->>'cabeza')::boolean = false) is not true then
    raise exception 'lectura cocina: %', j;
  end if;
  select array_agg(m->>'momento' order by i) into momentos from jsonb_array_elements(j->'momentos') with ordinality as a(m, i);
  if (momentos[1] = 'apertura' and momentos[array_length(momentos, 1)] = 'cierre'
      and momentos = (select array_agg(v order by array_position(array['apertura', 'servicio', 'limpieza', 'cierre'], v))
                      from unnest(momentos) v)) is not true then
    raise exception 'orden de momentos: %', momentos;
  end if;
  select count(*) into n from jsonb_array_elements(j->'momentos') m, jsonb_array_elements(m->'tareas') t
  where m->>'momento' = 'apertura' and t->>'id' = t_ap::text and t->'hecha' = 'null'::jsonb;
  if n <> 1 then raise exception 'falta la tarea de apertura: %', j; end if;
  resumen := resumen || 'lectura; ';

  -- 3. Marcar: el personal marca; Paco marca la misma y no truena, se queda la primera; un dia viejo se rechaza.
  o := public.marcar_tarea(t_ap, hoy, true);
  if (o ? 'foto_borrar' and o->>'foto_borrar' is null) is not true then raise exception 'marcar: %', o; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', paco, 'role', 'authenticated')::text, true);
  set local role authenticated;
  o := public.marcar_tarea(t_ap, hoy, true);
  if o->>'foto_borrar' is not null then raise exception 'segunda marca: %', o; end if;
  j := public.tareas_del_dia(rid, 'cocina');
  o := (select t from jsonb_array_elements(j->'momentos') m, jsonb_array_elements(m->'tareas') t where t->>'id' = t_ap::text);
  if ((j->>'cabeza')::boolean and o->'hecha'->>'por' = coc_nombre and o->'hecha'->>'a_las' is not null) is not true then
    raise exception 'la segunda marca piso a la primera: %', o;
  end if;
  begin
    perform public.marcar_tarea(t_ap, hoy - 1, true);
    raise exception 'marco un dia viejo';
  exception when others then
    if sqlerrm <> 'Ya cambió el día. Recarga.' then raise exception 'dia viejo: %', sqlerrm; end if;
  end;
  -- Alguien de loza no marca una tarea de cocina.
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', loz, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.marcar_tarea(t_ci, hoy, true);
    raise exception 'loza marco una tarea de cocina';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'loza marca cocina: %', sqlerrm; end if;
  end;
  resumen := resumen || 'marcar; ';

  -- 4. Foto: sin foto no; ruta de otra area no; con foto marca; al desmarcar sale la ruta para borrarla.
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', coc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.marcar_tarea(t_foto, hoy, true);
    raise exception 'marco sin foto';
  exception when others then
    if sqlerrm <> 'Esta tarea pide foto.' then raise exception 'sin foto: %', sqlerrm; end if;
  end;
  begin
    perform public.marcar_tarea(t_foto, hoy, true, rid || '/sala/' || to_char(hoy, 'YYYY-MM-DD') || '/' || gen_random_uuid() || '.jpg');
    raise exception 'marco con foto de otra area';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'foto de otra area: %', sqlerrm; end if;
  end;
  ruta := rid || '/cocina/' || to_char(hoy, 'YYYY-MM-DD') || '/' || gen_random_uuid() || '.jpg';
  -- La foto ya subida por quien marca (desde 0025 marcar_tarea pide la fila en storage.objects).
  reset role;
  insert into storage.objects (bucket_id, name, owner_id) values ('tareas', ruta, coc::text);
  set local role authenticated;
  o := public.marcar_tarea(t_foto, hoy, true, ruta);
  if o->>'foto_borrar' is not null then raise exception 'marcar con foto: %', o; end if;
  j := public.tareas_del_dia(rid, 'cocina');
  o := (select t from jsonb_array_elements(j->'momentos') m, jsonb_array_elements(m->'tareas') t where t->>'id' = t_foto::text);
  if ((o->>'pide_foto')::boolean and o->'hecha'->>'foto' = ruta) is not true then raise exception 'foto guardada: %', o; end if;
  o := public.marcar_tarea(t_foto, hoy, false);
  if (o->>'foto_borrar' = ruta) is not true then raise exception 'desmarcar no regreso la foto: %', o; end if;
  j := public.tareas_del_dia(rid, 'cocina');
  o := (select t from jsonb_array_elements(j->'momentos') m, jsonb_array_elements(m->'tareas') t where t->>'id' = t_foto::text);
  if (o->'hecha' = 'null'::jsonb) is not true then raise exception 'sigue marcada: %', o; end if;
  -- Regla de las politicas del bucket: el personal de cocina sube, ve y borra en cocina, no en sala.
  if (private.foto_tareas(rid::text, 'cocina') and not private.foto_tareas(rid::text, 'sala')) is not true then
    raise exception 'foto_tareas del personal';
  end if;
  resumen := resumen || 'foto; ';

  -- Politica select del bucket, sin la API de Storage: la fila de esa foto, ahora como si la hubiera subido Paco.
  -- La ve el personal de cocina (misma area, no la subio); el de loza no.
  reset role;
  update storage.objects set owner_id = paco::text where bucket_id = 'tareas' and name = ruta;
  perform set_config('request.jwt.claims', json_build_object('sub', coc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from storage.objects so where so.bucket_id = 'tareas' and so.name = ruta;
  if n <> 1 then raise exception 'el personal del area no ve la foto: %', n; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', loz, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from storage.objects so where so.bucket_id = 'tareas' and so.name = ruta;
  if n <> 0 then raise exception 'otra area ve la foto: %', n; end if;
  reset role;
  resumen := resumen || 'storage select; ';

  -- 5. El dueño marca (no tiene persona): por es su display_name. Luego la desmarca.
  -- Desactivar: el dueño quita y cambia el texto de una tarea ya marcada hoy; sigue hecha y con el texto copiado.
  -- Una desactivada sin marca ya no sale.
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.marcar_tarea(t_ci, hoy, true);
  j := public.tareas_del_dia(rid, 'cocina');
  o := (select t from jsonb_array_elements(j->'momentos') m, jsonb_array_elements(m->'tareas') t where t->>'id' = t_ci::text);
  if (o->'hecha'->>'por' = andres_nombre) is not true then raise exception 'marca del dueño: %', o; end if;
  perform public.marcar_tarea(t_ci, hoy, false);
  update public.task_templates set activa = false, texto = 'Prueba apertura cambiada' where id = t_ap;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'el dueño no pudo desactivar'; end if;
  update public.task_templates set activa = false where id = t_ci;
  j := public.tareas_del_dia(rid, 'cocina');
  o := (select t from jsonb_array_elements(j->'momentos') m, jsonb_array_elements(m->'tareas') t where t->>'id' = t_ap::text);
  if ((j->>'dueno')::boolean and o->>'texto' = 'Prueba apertura' and o->'hecha'->>'por' = coc_nombre) is not true then
    raise exception 'desactivada: %', o;
  end if;
  select count(*) into n from jsonb_array_elements(j->'momentos') m, jsonb_array_elements(m->'tareas') t where t->>'id' = t_ci::text;
  if n <> 0 then raise exception 'sale una desactivada sin marca'; end if;
  -- Una quitada ya no se marca por RPC.
  begin
    perform public.marcar_tarea(t_ci, hoy, true);
    raise exception 'se marco una tarea quitada';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'marcar quitada: %', sqlerrm; end if;
  end;
  -- Historial: t_ci ya existia hace 10 dias y se quito hoy. Hace 3 dias sale sin hacer; mañana ya no sale.
  reset role;
  if (select x.desactivada_at = now() from public.task_templates x where x.id = t_ci) is not true then
    raise exception 'desactivada_at no se lleno';
  end if;
  update public.task_templates set created_at = now() - interval '10 days' where id = t_ci;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.tareas_del_dia(rid, 'cocina', hoy - 3);
  o := (select t from jsonb_array_elements(j->'momentos') m, jsonb_array_elements(m->'tareas') t where t->>'id' = t_ci::text);
  if (o->>'texto' = 'Prueba cierre' and o->'hecha' = 'null'::jsonb) is not true then
    raise exception 'la quitada no sale en un dia pasado: %', j->'momentos';
  end if;
  j := public.tareas_del_dia(rid, 'cocina', hoy + 1);
  select count(*) into n from jsonb_array_elements(j->'momentos') m, jsonb_array_elements(m->'tareas') t where t->>'id' = t_ci::text;
  if n <> 0 then raise exception 'la quitada sale despues de quitarla'; end if;
  reset role;
  resumen := resumen || 'desactivar; ';

  -- 6. Asignar extras (Paco): a loza no, a alguien sin cuenta no, pasado mañana no; a su gente hoy si, con aviso.
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', paco, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.asignar_extra(rid, loz_staff, hoy, 'Prueba');
    raise exception 'Paco asigno a loza';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'extra a loza: %', sqlerrm; end if;
  end;
  begin
    perform public.asignar_extra(rid, sin_cuenta, hoy, 'Prueba');
    raise exception 'asigno a alguien sin cuenta';
  exception when others then
    if sqlerrm <> 'Esa persona no tiene cuenta.' then raise exception 'extra sin cuenta: %', sqlerrm; end if;
  end;
  begin
    perform public.asignar_extra(rid, coc_staff, hoy + 2, 'Prueba');
    raise exception 'asigno para pasado mañana';
  exception when others then
    if sqlerrm <> 'La tarea extra es para hoy o mañana.' then raise exception 'extra pasado mañana: %', sqlerrm; end if;
  end;
  e_hoy := public.asignar_extra(rid, coc_staff, hoy, 'Revisar el medidor del gas');
  reset role;
  select * into rec from public.notificaciones nt where nt.user_id = coc and nt.tipo = 'tarea';
  if (rec.restaurant_id = rid and rec.push and rec.titulo = 'Tarea nueva' and rec.cuerpo = 'Revisar el medidor del gas'
      and rec.url = '/olaf/tareas' and rec.clave = 'tarea:' || e_hoy) is not true then
    raise exception 'aviso tarea: %', row_to_json(rec);
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', paco, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.asignar_extra(rid, coc_staff, hoy + 1, 'Prueba de mañana');
  reset role;
  select count(*) into n from public.notificaciones nt
  where nt.user_id = coc and nt.tipo = 'tarea' and nt.cuerpo = 'Prueba de mañana (mañana)';
  if n <> 1 then raise exception 'aviso de mañana: %', n; end if;
  -- La persona marca su extra; alguien de loza no puede.
  perform set_config('request.jwt.claims', json_build_object('sub', coc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.marcar_extra(e_hoy, hoy, true);
  j := public.tareas_del_dia(rid, 'cocina');
  o := (select e from jsonb_array_elements(j->'extras') e where e->>'id' = e_hoy::text);
  if (o->>'para' = coc_staff::text and o->>'de_nombre' is not null and o->'hecha'->>'por' = coc_nombre) is not true then
    raise exception 'extra marcada: %', o;
  end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', loz, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.marcar_extra(e_hoy, hoy, false);
    raise exception 'loza desmarco una extra de cocina';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'loza marca extra: %', sqlerrm; end if;
  end;
  resumen := resumen || 'asignar extras; ';

  -- 7. Extra que pasa al area (d_a, nadie tiene turno): el personal ve la de Paco; la vuelta avisa a la cabeza una sola vez.
  reset role;
  insert into public.task_extras (restaurant_id, day, staff_id, area, texto, created_by)
  values (rid, d_a, paco_staff, 'cocina', 'Extra de Paco', andres) returning id into e_paco;
  insert into public.task_extras (restaurant_id, day, staff_id, area, texto, created_by)
  values (rid, d_a, coc_staff, 'cocina', 'Extra del personal', paco) returning id into e_coc;
  perform set_config('request.jwt.claims', json_build_object('sub', coc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.tareas_del_dia(rid, 'cocina', d_a);
  o := (select e from jsonb_array_elements(j->'extras') e where e->>'id' = e_paco::text);
  if ((o->>'al_area')::boolean and o->>'para' = paco_staff::text) is not true then
    raise exception 'el personal no ve la extra que paso al area: %', j->'extras';
  end if;
  reset role;
  n := private.recordatorios_tareas((d_a + time '12:00') at time zone tz);
  select * into rec from public.notificaciones nt where nt.user_id = paco and nt.tipo = 'tarea_al_area';
  if (rec.push and rec.titulo = 'Tareas · Cocina' and rec.url = '/olaf/tareas' and rec.clave like 'tarea_al_area:' || e_coc || ':%'
      and rec.cuerpo = coc_nombre || ' no está; su tarea pasó al área: Extra del personal') is not true then
    raise exception 'aviso al area: %', row_to_json(rec);
  end if;
  -- La extra de Paco no le avisa a el mismo: va a otra cabeza o a los dueños.
  select count(*) into n from public.notificaciones nt where nt.tipo = 'tarea_al_area' and nt.clave like 'tarea_al_area:' || e_paco || ':%';
  if (n >= 1 and not exists (select 1 from public.notificaciones nt
                             where nt.user_id = paco and nt.clave like 'tarea_al_area:' || e_paco || ':%')) is not true then
    raise exception 'aviso de la extra de Paco: %', n;
  end if;
  perform private.recordatorios_tareas((d_a + time '12:05') at time zone tz);
  select count(*) into n from public.notificaciones nt where nt.user_id = paco and nt.tipo = 'tarea_al_area';
  if n <> 1 then raise exception 'el aviso al area se repitio: %', n; end if;
  -- Con turno a las 09:00: pasa al area a las 10:01 sin entrada, no a las 09:59, y no si marco entrada.
  insert into public.shifts (restaurant_id, staff_id, day, starts_at, ends_at) values (rid, paco_staff, d_a, '09:00', '17:00');
  if (private.extra_al_area(paco_staff, d_a, tz, (d_a + time '10:01') at time zone tz)
      and not private.extra_al_area(paco_staff, d_a, tz, (d_a + time '09:59') at time zone tz)) is not true then
    raise exception 'regla de la hora de entrada';
  end if;
  -- Ahora Paco tiene turno ese dia y aun no es hora: el personal ya no ve su extra, pero si la suya.
  perform set_config('request.jwt.claims', json_build_object('sub', coc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.tareas_del_dia(rid, 'cocina', d_a);
  if (not exists (select 1 from jsonb_array_elements(j->'extras') e where e->>'id' = e_paco::text)
      and exists (select 1 from jsonb_array_elements(j->'extras') e where e->>'id' = e_coc::text)) is not true then
    raise exception 'el personal ve una extra ajena que no paso al area: %', j->'extras';
  end if;
  reset role;
  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, result)
  values (rid, paco_staff, d_a, 'entrada', (d_a + time '09:05') at time zone tz, 'gps', 'sin_gps');
  if private.extra_al_area(paco_staff, d_a, tz, (d_a + time '10:01') at time zone tz) is not false then
    raise exception 'paso al area aunque marco entrada';
  end if;
  -- Entrada tarde (10:30, despues de la hora de gracia): la extra sigue en el area.
  update public.attendance_marks set at = (d_a + time '10:30') at time zone tz
  where staff_id = paco_staff and day = d_a and kind = 'entrada';
  if (private.extra_al_area(paco_staff, d_a, tz, (d_a + time '10:31') at time zone tz)
      and private.extra_al_area(paco_staff, d_a, tz, (d_a + time '12:00') at time zone tz)) is not true then
    raise exception 'una entrada tarde regreso la extra a su persona';
  end if;
  resumen := resumen || 'extra al area; ';

  -- 8. Resumen: d_r solo cocina tiene turno. A las 09:55 nada; a las 10:05 del dia siguiente, al dueño y a la cabeza.
  -- t_ci (ya existia) se quito el dia siguiente a las 08:00, antes del resumen: cuenta como sin hacer en d_r.
  insert into public.shifts (restaurant_id, staff_id, day, starts_at) values (rid, coc_staff, d_r, '09:00');
  update public.task_templates set desactivada_at = (d_r + 1 + time '08:00') at time zone tz where id = t_ci;
  select count(*) + 1 into n_esp from public.task_templates t where t.restaurant_id = rid and t.area = 'cocina' and t.activa;
  perform private.recordatorios_tareas((d_r + 1 + time '09:55') at time zone tz);
  select count(*) into n from public.notificaciones nt where nt.restaurant_id = rid and nt.tipo = 'resumen_tareas';
  if n <> 0 then raise exception 'resumen antes de las 10: %', n; end if;
  perform private.recordatorios_tareas((d_r + 1 + time '10:05') at time zone tz);
  select * into rec from public.notificaciones nt where nt.user_id = andres and nt.tipo = 'resumen_tareas';
  if (rec.push and rec.titulo = 'Tareas de ayer' and rec.url = '/olaf/tareas'
      and rec.cuerpo = 'Cocina: ' || n_esp || ' sin hacer') is not true then
    raise exception 'resumen al dueño: %', row_to_json(rec);
  end if;
  select count(*) into n from public.notificaciones nt
  where nt.user_id = paco and nt.tipo = 'resumen_tareas' and nt.cuerpo = 'Cocina: ' || n_esp || ' sin hacer';
  if n <> 1 then raise exception 'resumen a la cabeza: %', n; end if;
  -- Otra vuelta a las 10:10 no lo repite (clave por persona y dia).
  select count(*) into n_esp2 from public.notificaciones nt where nt.restaurant_id = rid and nt.tipo = 'resumen_tareas';
  perform private.recordatorios_tareas((d_r + 1 + time '10:10') at time zone tz);
  select count(*) into n from public.notificaciones nt where nt.restaurant_id = rid and nt.tipo = 'resumen_tareas';
  if n <> n_esp2 then raise exception 'el resumen se repitio: % de mas', n - n_esp2; end if;
  -- Areas sin turno no salen: nadie fuera de dueños y cabezas de cocina lo recibe, y nadie con otro texto.
  select count(*) into n from public.notificaciones nt
  where nt.restaurant_id = rid and nt.tipo = 'resumen_tareas'
    and (nt.cuerpo <> 'Cocina: ' || n_esp || ' sin hacer'
         or (nt.user_id not in (select m.user_id from public.memberships m where m.restaurant_id = rid and m.role = 'dueno')
             and nt.user_id not in (select c.user_id from private.cabezas(rid, 'cocina') c)));
  if n <> 0 then raise exception 'resumen de areas sin turno: %', n; end if;
  -- Un dia sin turnos en ninguna area: no hay resumen.
  select count(*) into n_esp from public.notificaciones nt where nt.restaurant_id = rid and nt.tipo = 'resumen_tareas';
  perform private.recordatorios_tareas((d_n + 1 + time '10:05') at time zone tz);
  select count(*) into n from public.notificaciones nt where nt.restaurant_id = rid and nt.tipo = 'resumen_tareas';
  if n <> n_esp then raise exception 'resumen de un dia sin turnos: %', n - n_esp; end if;
  resumen := resumen || 'resumen; ';

  -- 9. Avisar al area: Paco a cocina llega a su gente con cuenta y no a el; a sala o a todas, no.
  select count(*) into n_esp
  from public.staff s join public.memberships m on m.user_id = s.user_id and m.restaurant_id = s.restaurant_id
  where s.restaurant_id = rid and s.active and s.area = 'cocina' and s.user_id <> paco;
  perform set_config('request.jwt.claims', json_build_object('sub', paco, 'role', 'authenticated')::text, true);
  set local role authenticated;
  n := public.avisar_area(rid, 'cocina', 'Junta a las 5');
  if (n = n_esp and n >= 1) is not true then raise exception 'avisar_area regreso % (esperado %)', n, n_esp; end if;
  begin
    perform public.avisar_area(rid, 'sala', 'Prueba');
    raise exception 'Paco aviso a sala';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'aviso a sala: %', sqlerrm; end if;
  end;
  begin
    perform public.avisar_area(rid, 'todas', 'Prueba');
    raise exception 'Paco aviso a todas';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'aviso a todas: %', sqlerrm; end if;
  end;
  reset role;
  select count(*) into n from public.notificaciones nt
  where nt.restaurant_id = rid and nt.tipo = 'aviso_area' and nt.cuerpo = 'Junta a las 5' and nt.titulo = 'Aviso · Cocina' and nt.push;
  if n <> n_esp then raise exception 'avisos creados: % (esperado %)', n, n_esp; end if;
  if exists (select 1 from public.notificaciones nt where nt.user_id = paco and nt.tipo = 'aviso_area') then
    raise exception 'Paco se aviso a si mismo';
  end if;
  if not exists (select 1 from public.notificaciones nt where nt.user_id = coc and nt.tipo = 'aviso_area') then
    raise exception 'el personal de cocina no recibio el aviso';
  end if;
  resumen := resumen || 'avisar al area';

  raise exception 'OK: %', resumen;
end $$;
