-- Prueba de 0041. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Antes de aplicar: pegar 0041 arriba de este bloque en la misma llamada de execute_sql. Después de aplicar: correr solo este bloque.
do $$
declare
  rid uuid; tz text; s jsonb; base date; jue date; vie date; dom date; lun date; mar date;
  soporte uuid := 'b3d098ba-9834-4db3-9f80-a6d08320a583';
  duenos int; st uuid; n int; t text; resumen text := '';
begin
  select id, coalesce(settings->>'timezone', 'America/Mexico_City'), settings into rid, tz, s from public.restaurants where slug = 'olaf';
  base := (now() at time zone tz)::date + 40;
  jue := base + ((4 - extract(isodow from base)::int + 7) % 7); -- primer jueves en o después de base
  vie := jue + 1; dom := jue + 3; lun := jue + 4; mar := jue + 5;
  select count(*) into duenos from public.memberships where restaurant_id = rid and role = 'dueno' and user_id <> soporte;

  -- 1. cierre_dia: el del día, el general o 23:00.
  if private.cierre_dia(s, jue) <> time '00:00' then raise exception 'cierre jueves: %', private.cierre_dia(s, jue); end if;
  if private.cierre_dia(s, dom) <> time '19:00' then raise exception 'cierre domingo'; end if;
  if private.cierre_dia(s, mar) <> time '23:00' then raise exception 'cierre martes'; end if;
  if private.cierre_dia('{"asistencia":{"cierre":"22:00","cierres":{"4":"25:00"}}}', jue) <> time '22:00' then raise exception 'cierre mal escrito'; end if;
  if private.cierre_dia('{}', jue) <> time '23:00' then raise exception 'cierre sin ajustes'; end if;
  resumen := resumen || 'cierre_dia ok; ';

  -- 2. Aviso del jueves: no a las 23:40 (aún abierto), sí el viernes 00:40 con la fecha del jueves; nunca a Soporte.
  perform private.recordatorios_resumen((jue + time '23:40') at time zone tz);
  if exists (select 1 from public.notificaciones where clave = 'resumen:' || rid || ':' || jue) then raise exception 'jueves avisó antes de cerrar'; end if;
  perform private.recordatorios_resumen((vie + time '00:40') at time zone tz);
  select count(*), string_agg(url, ',') into n, t from public.notificaciones where clave = 'resumen:' || rid || ':' || jue;
  if n <> duenos then raise exception 'jueves: % avisos, esperaba %', n, duenos; end if;
  if t not like '%dia=' || jue || '%' then raise exception 'url jueves: %', t; end if;
  if exists (select 1 from public.notificaciones where user_id = soporte and clave = 'resumen:' || rid || ':' || jue) then raise exception 'Soporte recibió aviso'; end if;
  resumen := resumen || 'jueves 00:40 ok; ';

  -- 3. Martes 23:20 no, 23:40 sí. Domingo 19:20 no, 19:40 sí. Lunes nunca.
  perform private.recordatorios_resumen((mar + time '23:20') at time zone tz);
  if exists (select 1 from public.notificaciones where clave = 'resumen:' || rid || ':' || mar) then raise exception 'martes avisó antes'; end if;
  perform private.recordatorios_resumen((mar + time '23:40') at time zone tz);
  if (select count(*) from public.notificaciones where clave = 'resumen:' || rid || ':' || mar) <> duenos then raise exception 'martes sin aviso'; end if;
  perform private.recordatorios_resumen((dom + time '19:20') at time zone tz);
  if exists (select 1 from public.notificaciones where clave = 'resumen:' || rid || ':' || dom) then raise exception 'domingo avisó antes'; end if;
  perform private.recordatorios_resumen((dom + time '19:40') at time zone tz);
  if (select count(*) from public.notificaciones where clave = 'resumen:' || rid || ':' || dom) <> duenos then raise exception 'domingo sin aviso'; end if;
  perform private.recordatorios_resumen((lun + time '23:40') at time zone tz);
  if exists (select 1 from public.notificaciones where clave = 'resumen:' || rid || ':' || lun) then raise exception 'lunes avisó'; end if;
  resumen := resumen || 'martes/domingo/lunes ok; ';

  -- 4. Salida de un turno "Cierre" del jueves: no a las 23:00, sí a las 00:00 del viernes.
  select sf.id into st from public.staff sf
    join public.memberships mb on mb.user_id = sf.user_id and mb.restaurant_id = sf.restaurant_id
   where sf.restaurant_id = rid and sf.active and mb.role in ('jefe', 'personal') limit 1;
  delete from public.shifts where staff_id = st and day = jue;
  insert into public.shifts (restaurant_id, staff_id, day, starts_at, ends_at) values (rid, st, jue, '16:00', null);
  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, result)
    values (rid, st, jue, 'entrada', (jue + time '16:00') at time zone tz, 'qr', 'qr');
  perform private.recordatorios((jue + time '23:00') at time zone tz);
  if exists (select 1 from public.notificaciones where clave = 'salida:' || st || ':' || jue) then raise exception 'salida avisada a las 23:00'; end if;
  perform private.recordatorios((vie + time '00:00') at time zone tz);
  if not exists (select 1 from public.notificaciones where clave = 'salida:' || st || ':' || jue) then raise exception 'sin aviso de salida a medianoche'; end if;
  resumen := resumen || 'salida de cierre ok; ';

  -- 5. Un cierre mal escrito no truena la tarea avisos.
  update public.restaurants set settings = jsonb_set(settings, '{asistencia,cierres,2}', '"25:00"') where id = rid;
  perform private.recordatorios_resumen((mar + 7 + time '23:40') at time zone tz);
  perform private.recordatorios((mar + 7 + time '23:40') at time zone tz);
  resumen := resumen || 'cierre mal escrito no truena; ';

  -- 6. resumen_bot acepta textos largos (JSON del resumen con frases).
  insert into public.resumen_bot (restaurant_id, dia, huella, texto) values (rid, jue, 'prueba', repeat('x', 1500));
  resumen := resumen || 'resumen_bot 1500 ok; ';

  raise exception 'OK: %', resumen;
end $$;
