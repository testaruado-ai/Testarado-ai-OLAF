-- Prueba de 0028 asistencia sin señal. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, después de aplicar 0028. Usa a Alma (personal, con staff ligado) de 'olaf'.
-- Las horas son relativas a now(); si se corre a menos de 10 min de las 06:00 locales (cambio de día laboral) puede fallar: repetir.
-- Sin assert: "if (...) is not true" también falla con null.
do $$
declare
  rid uuid;
  tz text;
  alma uuid;
  alma_staff uuid;
  hoy date;
  p1 timestamptz := now() - interval '5 minutes';
  p2 timestamptz := now() - interval '2 minutes';
  p7 timestamptz := to_timestamp(floor(extract(epoch from now() - interval '6 minutes') / 120) * 120 + 10);
  c1 text;
  c2 text;
  r record;
  r2 record;
  n int;
  nsal int;
  resumen text := '';
begin
  select x.id, coalesce(x.settings->>'timezone', 'America/Mexico_City') into rid, tz from public.restaurants x where x.slug = 'olaf';
  select m.user_id into alma from public.memberships m where m.restaurant_id = rid and m.username = 'alma';
  select s.id into alma_staff from public.staff s where s.restaurant_id = rid and s.user_id = alma;
  if (rid is not null and alma is not null and alma_staff is not null) is not true then
    raise exception 'faltan datos demo';
  end if;
  hoy := private.dia_laboral(now(), tz);
  c1 := private.qr_codigo(rid, floor(extract(epoch from p1) / 120)::bigint);
  c2 := private.qr_codigo(rid, floor(extract(epoch from p2) / 120)::bigint);

  -- Arranque limpio: sin avisos, marcas ni asistencia de Alma en los días que se usan.
  update public.restaurants set settings = settings #- '{asistencia,medio_h}' #- '{asistencia,completo_h}' where id = rid;
  delete from public.notificaciones where user_id = alma or clave like ('%:' || alma_staff || ':%');
  delete from public.attendance_marks where staff_id = alma_staff and day between hoy - 1 and hoy + 1;
  delete from public.attendance where staff_id = alma_staff and day between hoy - 1 and hoy + 1;
  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);

  -- 1. Entrada sin señal: kind entrada, result sin_senal, at = p_at, method qr.
  select * into r from public.marcar_asistencia_sin_senal(rid, c1, p1);
  if (r.kind = 'entrada' and r.result = 'sin_senal' and r.at = p1) is not true then
    raise exception 'entrada sin senal: %', row_to_json(r);
  end if;
  select count(*) into n from public.attendance_marks m
  where m.staff_id = alma_staff and m.kind = 'entrada' and m.at = p1 and m.method = 'qr' and m.result = 'sin_senal';
  if n <> 1 then raise exception 'marca guardada sin senal: %', n; end if;
  resumen := resumen || 'entrada sin señal; ';

  -- 2. Reenviar la misma llamada regresa la misma fila, sin duplicar.
  select * into r2 from public.marcar_asistencia_sin_senal(rid, c1, p1);
  if (r2.kind = r.kind and r2.at = r.at and r2.day = r.day and r2.result = r.result and r2.points = r.points) is not true then
    raise exception 'reenvio distinto: % vs %', row_to_json(r2), row_to_json(r);
  end if;
  select count(*) filter (where m.kind = 'entrada'), count(*) filter (where m.kind = 'salida') into n, nsal
  from public.attendance_marks m where m.staff_id = alma_staff and m.day between hoy - 1 and hoy + 1;
  if (n = 1 and nsal = 0) is not true then raise exception 'reenvio duplico: entradas %, salidas %', n, nsal; end if;
  resumen := resumen || 'reenvío idempotente; ';

  -- 3. Salida temprana (menos de medio_h): sin confirmar falla y no guarda; confirmada guarda salida con 0 puntos.
  begin
    perform * from public.marcar_asistencia_sin_senal(rid, c2, p2);
    raise exception 'salida temprana sin confirmar paso';
  exception when others then
    if sqlerrm not like '%Salida antes de tiempo: márcala otra vez con señal.%' then raise; end if;
  end;
  select count(*) into n from public.attendance_marks m
  where m.staff_id = alma_staff and m.day between hoy - 1 and hoy + 1 and m.kind = 'salida';
  if n <> 0 then raise exception 'guardo salida sin confirmar: %', n; end if;
  select * into r from public.marcar_asistencia_sin_senal(rid, c2, p2, true);
  if (r.kind = 'salida' and r.result = 'sin_senal' and r.at = p2 and r.points = 0) is not true then
    raise exception 'salida confirmada: %', row_to_json(r);
  end if;
  resumen := resumen || 'salida temprana; ';

  -- 4. Con entrada y salida, otra marca válida (a más de 150 s de ambas) falla.
  begin
    perform * from public.marcar_asistencia_sin_senal(rid,
      private.qr_codigo(rid, floor(extract(epoch from now() - interval '10 minutes') / 120)::bigint),
      now() - interval '10 minutes', true);
    raise exception 'marco con entrada y salida';
  exception when others then
    if sqlerrm not like '%Ya marcaste tu entrada y tu salida%' then raise; end if;
  end;
  resumen := resumen || 'ya completo; ';

  -- 5. Fuera de rango: hace 31 min y a futuro (+2 min) dan el mismo error de más de 30 minutos.
  delete from public.attendance_marks where staff_id = alma_staff and day between hoy - 1 and hoy + 1;
  delete from public.attendance where staff_id = alma_staff and day between hoy - 1 and hoy + 1;
  begin
    perform * from public.marcar_asistencia_sin_senal(rid,
      private.qr_codigo(rid, floor(extract(epoch from now() - interval '31 minutes') / 120)::bigint),
      now() - interval '31 minutes');
    raise exception 'acepto marca de hace 31 min';
  exception when others then
    if sqlerrm not like '%Esa marca tiene más de 30 minutos. Avísale a tu jefe.%' then raise; end if;
  end;
  begin
    perform * from public.marcar_asistencia_sin_senal(rid,
      private.qr_codigo(rid, floor(extract(epoch from now() + interval '2 minutes') / 120)::bigint),
      now() + interval '2 minutes');
    raise exception 'acepto marca a futuro';
  exception when others then
    if sqlerrm not like '%Esa marca tiene más de 30 minutos. Avísale a tu jefe.%' then raise; end if;
  end;
  resumen := resumen || 'fuera de rango; ';

  -- 6. Código de 2 ventanas antes de la de p_at: no corresponde.
  begin
    perform * from public.marcar_asistencia_sin_senal(rid,
      private.qr_codigo(rid, floor(extract(epoch from p1) / 120)::bigint - 2), p1);
    raise exception 'acepto codigo equivocado';
  exception when others then
    if sqlerrm not like '%Ese QR no corresponde a la hora de la marca.%' then raise; end if;
  end;
  select count(*) into n from public.attendance_marks m where m.staff_id = alma_staff and m.day between hoy - 1 and hoy + 1;
  if n <> 0 then raise exception 'codigo equivocado guardo marca: %', n; end if;
  resumen := resumen || 'código equivocado; ';

  -- 7. Gracia: p_at en el segundo 10 de su ventana acepta el código de la ventana anterior.
  select * into r from public.marcar_asistencia_sin_senal(rid,
    private.qr_codigo(rid, floor(extract(epoch from p7) / 120)::bigint - 1), p7);
  if (r.kind = 'entrada' and r.result = 'sin_senal' and r.at = p7) is not true then
    raise exception 'gracia: %', row_to_json(r);
  end if;
  resumen := resumen || 'gracia; ';

  -- 8. Aviso de confirmación de la entrada del caso 1 (se vuelve a crear la marca de p1 tras la limpieza del caso 5: ventana propia).
  delete from public.attendance_marks where staff_id = alma_staff and day between hoy - 1 and hoy + 1;
  delete from public.attendance where staff_id = alma_staff and day between hoy - 1 and hoy + 1;
  delete from public.notificaciones where user_id = alma;
  perform * from public.marcar_asistencia_sin_senal(rid, c1, p1);
  select count(*) into n from public.notificaciones x
  where x.user_id = alma and x.tipo = 'marca'
    and x.cuerpo = 'Entrada registrada ' || to_char(p1 at time zone tz, 'HH24:MI') || ' · enviada sin señal';
  if n <> 1 then raise exception 'aviso de confirmacion: %', n; end if;
  resumen := resumen || 'aviso; ';

  -- 9. Marca guardada en línea (at = p1 + 20 s) y reintentada sin señal con p1: regresa la entrada en línea, sin salida falsa.
  delete from public.attendance_marks where staff_id = alma_staff and day between hoy - 1 and hoy + 1;
  delete from public.attendance where staff_id = alma_staff and day between hoy - 1 and hoy + 1;
  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, result)
  values (rid, alma_staff, private.dia_laboral(p1, tz), 'entrada', p1 + interval '20 seconds', 'qr', 'qr');
  insert into public.attendance (restaurant_id, staff_id, day, points, source)
  values (rid, alma_staff, private.dia_laboral(p1, tz), 1, 'marcas');
  select * into r from public.marcar_asistencia_sin_senal(rid, c1, p1);
  if (r.kind = 'entrada' and r.result = 'qr' and r.at = p1 + interval '20 seconds') is not true then
    raise exception 'misma marca en linea: %', row_to_json(r);
  end if;
  select count(*) filter (where m.kind = 'salida'), count(*) into nsal, n
  from public.attendance_marks m where m.staff_id = alma_staff and m.day between hoy - 1 and hoy + 1;
  if (nsal = 0 and n = 1) is not true then raise exception 'misma marca en linea inserto: salidas %, total %', nsal, n; end if;
  resumen := resumen || 'misma marca en línea; ';

  -- 10. Marca ya guardada de hace 31 min: reenviar su p_at exacto con su código la regresa en vez del error de 30 minutos.
  delete from public.attendance_marks where staff_id = alma_staff and day between hoy - 1 and hoy + 1;
  delete from public.attendance where staff_id = alma_staff and day between hoy - 1 and hoy + 1;
  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, result)
  values (rid, alma_staff, private.dia_laboral(now() - interval '31 minutes', tz), 'entrada', now() - interval '31 minutes', 'qr', 'qr');
  insert into public.attendance (restaurant_id, staff_id, day, points, source)
  values (rid, alma_staff, private.dia_laboral(now() - interval '31 minutes', tz), 1, 'marcas');
  select * into r from public.marcar_asistencia_sin_senal(rid,
    private.qr_codigo(rid, floor(extract(epoch from now() - interval '31 minutes') / 120)::bigint),
    now() - interval '31 minutes');
  if (r.kind = 'entrada' and r.result = 'qr' and r.at = now() - interval '31 minutes') is not true then
    raise exception 'reenvio de marca de hace 31 min: %', row_to_json(r);
  end if;
  resumen := resumen || 'reenvío tras 30 min; ';

  raise exception 'OK: 0028 (%)', resumen;
end;
$$;
