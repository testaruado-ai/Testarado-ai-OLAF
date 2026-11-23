-- Prueba de 0038 resumen. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Antes de aplicar: pegar 0038 arriba de este bloque en la misma llamada de execute_sql. Después de aplicar: correr solo este bloque.
do $$
declare
  rid uuid;
  tz text;
  d date;        -- un día abierto
  lunes date;    -- un día cerrado
  dueno uuid;
  jefe uuid;
  duenos int;
  n int;
  texto text;
  resumen text := '';
begin
  select id, coalesce(settings->>'timezone', 'America/Mexico_City') into rid, tz from public.restaurants where slug = 'olaf';
  d := (now() at time zone tz)::date + 30;                      -- lejos de hoy: no choca con avisos reales
  if extract(isodow from d) = 1 then d := d + 1; end if;
  lunes := d + (8 - extract(isodow from d)::int);               -- el lunes siguiente
  select count(*) into duenos from public.memberships where restaurant_id = rid and role = 'dueno';
  select user_id into dueno from public.memberships where restaurant_id = rid and role = 'dueno' limit 1;
  select user_id into jefe from public.memberships where restaurant_id = rid and role = 'jefe' limit 1;

  -- 1. Antes de la hora (cierre 23:00 + 30) no avisa.
  if private.recordatorios_resumen((d + time '23:00') at time zone tz) <> 0 then raise exception 'avisó antes de la hora'; end if;
  resumen := resumen || 'antes de la hora no; ';

  -- 2. Después de la hora: uno por dueño, por la tarea de avisos de siempre (recordatorios_pedido → extra).
  perform private.recordatorios_pedido((d + time '23:40') at time zone tz);
  select count(*), min(cuerpo) into n, texto from public.notificaciones where clave = 'resumen:' || rid || ':' || d and tipo = 'resumen_dia';
  if n <> duenos then raise exception 'esperaba % avisos y hay %', duenos, n; end if;
  if texto not like '%, ya está tu resumen de hoy.' then raise exception 'texto: %', texto; end if;
  if (select count(*) from public.notificaciones n2 join public.memberships m on m.user_id = n2.user_id and m.restaurant_id = rid
      where n2.clave = 'resumen:' || rid || ':' || d and m.role <> 'dueno') <> 0 then raise exception 'le llegó a alguien que no es dueño'; end if;
  resumen := resumen || n || ' avisos "' || texto || '"; ';

  -- 3. No repite.
  if private.recordatorios_resumen((d + time '23:50') at time zone tz) <> 0 then raise exception 'repitió'; end if;
  resumen := resumen || 'no repite; ';

  -- 4. Día cerrado (lunes): no avisa.
  if private.recordatorios_resumen((lunes + time '23:40') at time zone tz) <> 0 then raise exception 'avisó en día cerrado'; end if;
  resumen := resumen || 'lunes no; ';

  -- 5. resumen_bot: el dueño escribe y lee; un jefe no.
  perform set_config('request.jwt.claims', json_build_object('sub', dueno, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.resumen_bot (restaurant_id, dia, huella, texto) values (rid, d, 'abc', 'Hola Andrés.');
  select count(*) into n from public.resumen_bot where restaurant_id = rid and dia = d;
  if n <> 1 then raise exception 'el dueño no lee su caché'; end if;
  reset role;
  if jefe is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', jefe, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.resumen_bot where restaurant_id = rid;
    if n <> 0 then raise exception 'el jefe ve la caché del bot'; end if;
    begin
      insert into public.resumen_bot (restaurant_id, dia, huella, texto) values (rid, d, 'xyz', 'x');
      raise exception 'el jefe pudo escribir';
    exception when insufficient_privilege then null;
    end;
    reset role;
  end if;
  resumen := resumen || 'caché solo del dueño; ';

  raise exception 'OK: %', resumen;
end $$;
