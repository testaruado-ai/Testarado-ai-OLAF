-- Prueba de 0042. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Antes de aplicar: pegar 0042 arriba de este bloque en la misma llamada de execute_sql. Después de aplicar: correr solo este bloque.
do $$
declare
  rid uuid; tz text; base date; dom date; lunes date;
  soporte uuid := 'b3d098ba-9834-4db3-9f80-a6d08320a583';
  otro uuid; duenos int; n int; t text; resumen text := '';
begin
  select id, coalesce(settings->>'timezone', 'America/Mexico_City') into rid, tz from public.restaurants where slug = 'olaf';
  base := (now() at time zone tz)::date + 40;
  dom := base + ((7 - extract(isodow from base)::int + 7) % 7); -- primer domingo en o después de base
  lunes := dom - 6;
  select count(*) into duenos from public.memberships where restaurant_id = rid and role = 'dueno' and user_id <> soporte;

  -- 1. Sábado 20:00 y domingo 18:55: nada. Domingo 19:05: uno por dueño, sin Soporte, con la semana en la url.
  perform private.recordatorios_reporte(((dom - 1) + time '20:00') at time zone tz);
  perform private.recordatorios_reporte((dom + time '18:55') at time zone tz);
  if exists (select 1 from public.notificaciones where clave = 'reporte:' || rid || ':' || lunes) then raise exception 'avisó antes de las 19:00'; end if;
  perform private.recordatorios_extra((dom + time '19:05') at time zone tz);
  select count(*), min(url) into n, t from public.notificaciones where clave = 'reporte:' || rid || ':' || lunes;
  if n <> duenos then raise exception 'domingo: % avisos, esperaba %', n, duenos; end if;
  if t <> '/olaf/finanzas?semana=' || lunes || '&seccion=reporte' then raise exception 'url: %', t; end if;
  if exists (select 1 from public.notificaciones where user_id = soporte and clave = 'reporte:' || rid || ':' || lunes) then raise exception 'Soporte recibió el reporte'; end if;
  resumen := resumen || 'domingo 19:05 ok; ';

  -- 2. Otra vuelta del cron el mismo domingo no repite; el lunes no hay aviso.
  perform private.recordatorios_reporte((dom + time '22:00') at time zone tz);
  if (select count(*) from public.notificaciones where clave = 'reporte:' || rid || ':' || lunes) <> duenos then raise exception 'se repitió'; end if;
  perform private.recordatorios_reporte(((dom + 1) + time '10:00') at time zone tz);
  if exists (select 1 from public.notificaciones where clave = 'reporte:' || rid || ':' || (dom + 1)) then raise exception 'avisó en lunes'; end if;
  resumen := resumen || 'sin repetir ok; ';

  -- 3. Trigger: a Soporte no se le guarda ningún aviso; a otro dueño sí.
  select user_id into otro from public.memberships where restaurant_id = rid and role = 'dueno' and user_id <> soporte limit 1;
  insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
  values (rid, soporte, 'sin_salida_equipo', 'Prueba', 'Prueba', '/olaf/inicio', 'prueba0042:soporte', false),
         (rid, otro, 'sin_salida_equipo', 'Prueba', 'Prueba', '/olaf/inicio', 'prueba0042:otro', false);
  if exists (select 1 from public.notificaciones where clave = 'prueba0042:soporte') then raise exception 'Soporte recibió aviso'; end if;
  if not exists (select 1 from public.notificaciones where clave = 'prueba0042:otro') then raise exception 'el otro dueño no recibió aviso'; end if;
  resumen := resumen || 'trigger soporte ok; ';

  raise exception 'OK: %', resumen;
end;
$$;
