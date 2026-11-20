-- Prueba de 0027 asistencia solo con QR. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, después de aplicar 0027. Usa a Alma (personal, con staff ligado) y a Cristian (jefe) de 'olaf'.
-- Turnos de prueba el 2027-03-09. Sin assert: "if (...) is not true" también falla con null.
do $$
declare
  rid uuid;
  tz text;
  alma uuid;
  cristian uuid;
  alma_staff uuid;
  v bigint := floor(extract(epoch from now()) / 120)::bigint;
  d date := '2027-03-09';
  hoy date;
  pase text;
  tok text;
  r record;
  n int;
  resumen text := '';
begin
  select x.id, coalesce(x.settings->>'timezone', 'America/Mexico_City') into rid, tz from public.restaurants x where x.slug = 'olaf';
  select m.user_id into alma from public.memberships m where m.restaurant_id = rid and m.username = 'alma';
  select m.user_id into cristian from public.memberships m where m.restaurant_id = rid and m.username = 'cristian' and m.role = 'jefe';
  select s.id into alma_staff from public.staff s where s.restaurant_id = rid and s.user_id = alma;
  if (rid is not null and alma is not null and cristian is not null and alma_staff is not null) is not true then
    raise exception 'faltan datos demo';
  end if;
  hoy := private.dia_laboral(now(), tz);

  -- Arranque limpio: módulo asistencia, cierre por omisión (23:00), sin avisos, turnos, marcas ni asistencia de Alma hoy ni el día de prueba.
  update public.restaurants set modules = array_append(modules, 'asistencia') where id = rid and not ('asistencia' = any(modules));
  update public.restaurants set settings = settings #- '{asistencia,cierre}' where id = rid;
  delete from public.notificaciones where user_id = alma or clave like ('%:' || alma_staff || ':%');
  delete from public.shifts where staff_id = alma_staff and day between d - 1 and d + 1;
  delete from public.attendance_marks where staff_id = alma_staff and day in (hoy, d - 1, d, d + 1);
  delete from public.attendance where staff_id = alma_staff and day in (hoy, d - 1, d, d + 1);

  -- 1. Código de 2 minutos: el de la ventana actual da pase; el de hace 2 ventanas no.
  pase := public.pase_qr('olaf', private.qr_codigo(rid, v));
  if pase is null then raise exception 'pase con el codigo actual: null'; end if;
  if public.pase_qr('olaf', private.qr_codigo(rid, v - 2)) is not null then
    raise exception 'pase con codigo de hace 2 ventanas';
  end if;
  resumen := resumen || 'ventana; ';

  -- 2. Gracia: la ventana anterior solo sirve en los primeros 30 s de la actual.
  if floor(extract(epoch from now()))::bigint % 120 >= 30 then
    if public.pase_qr('olaf', private.qr_codigo(rid, v - 1)) is not null then
      raise exception 'pase con la ventana anterior fuera de la gracia';
    end if;
    resumen := resumen || 'sin gracia (probado: rechaza la anterior); ';
  else
    if public.pase_qr('olaf', private.qr_codigo(rid, v - 1)) is null then
      raise exception 'gracia no acepta la ventana anterior';
    end if;
    resumen := resumen || 'gracia (probado: acepta la anterior); ';
  end if;

  -- 3. Alma marca: sin pase falla; con pase, result qr y sin distancia.
  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  begin
    perform * from public.marcar_asistencia(rid, 'entrada', 19.4, -99.1, 5);
    raise exception 'marco sin pase';
  exception when others then
    if sqlerrm not like '%Escanea el QR de la entrada para marcar%' then raise; end if;
  end;
  select * into r from public.marcar_asistencia(rid, 'entrada', 19.4, -99.1, 5, pase);
  if (r.result = 'qr' and r.distance_m is null and r.kind = 'entrada') is not true then
    raise exception 'marca con pase: %', row_to_json(r);
  end if;
  select count(*) into n from public.attendance_marks m
  where m.staff_id = alma_staff and m.day = hoy and m.kind = 'entrada' and m.method = 'qr' and m.result = 'qr'
    and m.distance_m is null and m.accuracy_m is null;
  if n <> 1 then raise exception 'marca guardada con gps: %', n; end if;
  resumen := resumen || 'marcar solo con pase; ';

  -- 4. Pantalla: el jefe crea el permiso y sirve; el personal no puede.
  perform set_config('request.jwt.claims', json_build_object('sub', cristian, 'role', 'authenticated')::text, true);
  tok := public.crear_pantalla_qr(rid);
  if (tok is not null and private.pantalla_qr(tok) = rid) is not true then
    raise exception 'permiso de jefe no sirve';
  end if;
  select * into r from public.qr_de_pantalla(tok);
  if (r.codigo = private.qr_codigo(rid, v) and r.vence = to_timestamp((v + 1) * 120)) is not true then
    raise exception 'qr_de_pantalla sin ventana de 2 min: %', row_to_json(r);
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  begin
    perform public.crear_pantalla_qr(rid);
    raise exception 'personal creo pantalla';
  exception when others then
    if sqlerrm not like '%Solo el dueño o un jefe muestran el código%' then raise; end if;
  end;
  resumen := resumen || 'pantalla jefe y vence 2 min; ';

  -- 5. Recordatorios con turno 07:00-15:00: entrada desde 5 min antes; salida desde 5 min antes de las 15:00 (con entrada).
  perform set_config('request.jwt.claims', null, true);
  delete from public.notificaciones where user_id = alma or clave like ('%:' || alma_staff || ':%');
  insert into public.shifts (restaurant_id, staff_id, day, starts_at, ends_at) values (rid, alma_staff, d, '07:00', '15:00');
  perform private.recordatorios((d + time '06:54') at time zone tz);
  select count(*) into n from public.notificaciones x where x.user_id = alma and x.tipo = 'entrada';
  if n <> 0 then raise exception 'entrada 06:54: %', n; end if;
  perform private.recordatorios((d + time '06:55') at time zone tz);
  select count(*) into n from public.notificaciones x
  where x.user_id = alma and x.clave = 'entrada:' || alma_staff || ':' || d and x.tipo = 'entrada' and x.push
    and x.cuerpo = 'Marca tu entrada: hoy entras a las 07:00. Escanea el QR de la entrada.';
  if n <> 1 then raise exception 'entrada 06:55: %', n; end if;

  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, result)
  values (rid, alma_staff, d, 'entrada', (d + time '07:01') at time zone tz, 'qr', 'qr');
  perform private.recordatorios((d + time '14:54') at time zone tz);
  select count(*) into n from public.notificaciones x where x.user_id = alma and x.tipo = 'salida';
  if n <> 0 then raise exception 'salida 14:54: %', n; end if;
  perform private.recordatorios((d + time '14:55') at time zone tz);
  select count(*) into n from public.notificaciones x
  where x.user_id = alma and x.clave = 'salida:' || alma_staff || ':' || d and x.tipo = 'salida' and x.push
    and x.cuerpo = 'Tu salida es a las 15:00. Al salir, escanea el QR de la entrada.';
  if n <> 1 then raise exception 'salida 14:55: %', n; end if;
  resumen := resumen || 'avisos con ends_at; ';

  -- 6. Turno sin ends_at (cierre 23:00 por omisión): salida a las 22:55 con el texto corto.
  delete from public.notificaciones x where x.user_id = alma and x.tipo = 'salida';
  update public.shifts set ends_at = null where staff_id = alma_staff and day = d;
  perform private.recordatorios((d + time '22:54') at time zone tz);
  select count(*) into n from public.notificaciones x where x.user_id = alma and x.tipo = 'salida';
  if n <> 0 then raise exception 'cierre 22:54: %', n; end if;
  perform private.recordatorios((d + time '22:55') at time zone tz);
  select count(*) into n from public.notificaciones x
  where x.user_id = alma and x.clave = 'salida:' || alma_staff || ':' || d and x.tipo = 'salida'
    and x.cuerpo = 'Al salir, escanea el QR de la entrada.';
  if n <> 1 then raise exception 'cierre 22:55: %', n; end if;
  resumen := resumen || 'aviso sin ends_at; ';

  raise exception 'OK: 0027 (%)', resumen;
end;
$$;
