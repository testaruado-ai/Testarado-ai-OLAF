-- Prueba de 0015 asistencia del equipo. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, despues de aplicar 0015. Si algo falla, el error dice que comprobacion.
-- Usa a Alma (personal, con staff ligado) y a Andres (dueno) del restaurante 'olaf', buscados por username.
-- Sin assert (plpgsql.check_asserts puede estar apagado): "if (...) is not true" tambien falla con null.
do $$
declare
  rid uuid;
  tz text;
  hoy date;
  alma uuid;
  andres uuid;
  alma_staff uuid;
  otra_staff uuid;
  r record;
  n int;
  i int;
  horas int[] := array[7, 4, 2, null];      -- null = salida sin entrada
  esperado numeric[] := array[1, 0.5, 0, 1];
  v_min bigint;
  cod_actual text;
  cod_anterior text;
  cod_viejo text;
  pase text;
  secreto text;
  v_exp bigint;
  resumen text := '';
begin
  select x.id, coalesce(x.settings->>'timezone', 'America/Mexico_City') into rid, tz from public.restaurants x where x.slug = 'olaf';
  select m.user_id into alma from public.memberships m where m.restaurant_id = rid and m.username = 'alma';
  select m.user_id into andres from public.memberships m where m.restaurant_id = rid and m.username = 'andres';
  select s.id into alma_staff from public.staff s where s.restaurant_id = rid and s.user_id = alma;
  select s.id into otra_staff from public.staff s where s.restaurant_id = rid and s.id <> alma_staff limit 1;
  if (rid is not null and alma is not null and andres is not null and alma_staff is not null and otra_staff is not null) is not true then
    raise exception 'faltan datos demo';
  end if;
  hoy := private.dia_laboral(now(), tz);

  -- 1. Dia laboral: corta a las 06:00 hora local.
  if (private.dia_laboral('2026-11-17 07:30+00', 'America/Mexico_City') = '2026-11-16') is not true then
    raise exception 'dia_laboral 01:30 local';
  end if;
  if (private.dia_laboral('2026-11-16 21:00+00', 'America/Mexico_City') = '2026-11-16') is not true then
    raise exception 'dia_laboral 15:00 local';
  end if;
  resumen := resumen || 'dia_laboral; ';

  -- Arranque limpio: restaurante sin ubicacion, sin marcas de hoy, sin asistencia de Alma hoy. Una marca de otra persona.
  update public.restaurants set settings = settings - 'asistencia' where id = rid;
  delete from public.attendance_marks where restaurant_id = rid and day = hoy;
  delete from public.attendance where staff_id = alma_staff and day = hoy;
  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, method, result)
  values (rid, otra_staff, hoy, 'entrada', 'gps', 'sin_gps');

  -- 2. Alma marca entrada sin ubicacion.
  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.marcar_asistencia(rid, 'entrada');
  if (r.kind = 'entrada' and r.result = 'sin_gps' and r.points = 1 and r.distance_m is null and r.day = hoy) is not true then
    raise exception 'entrada sin gps: %', row_to_json(r);
  end if;
  resumen := resumen || 'entrada sin_gps; ';

  -- 3. Entrada doble.
  begin
    perform public.marcar_asistencia(rid, 'entrada');
    raise exception 'la entrada doble no fallo';
  exception when others then
    if sqlerrm <> 'Ya marcaste tu entrada hoy' then raise exception 'entrada doble: %', sqlerrm; end if;
  end;
  resumen := resumen || 'entrada doble; ';

  -- 4. Alma no escribe directo ni ve marcas ajenas; si ve la suya. No ve el QR.
  begin
    insert into public.attendance_marks (restaurant_id, staff_id, day, kind, method, result)
    values (rid, alma_staff, hoy, 'salida', 'qr', 'qr');
    raise exception 'Alma pudo insertar directo en attendance_marks';
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.attendance_marks m where m.staff_id <> alma_staff;
  if n <> 0 then raise exception 'Alma ve marcas de otros: %', n; end if;
  select count(*) into n from public.attendance_marks m where m.staff_id = alma_staff and m.day = hoy;
  if n <> 1 then raise exception 'Alma ve sus marcas: %', n; end if;
  begin
    perform public.qr_asistencia(rid);
    raise exception 'personal vio el QR';
  exception when others then
    if sqlerrm <> 'Solo el dueño o el jefe muestran el código' then raise exception 'qr personal: %', sqlerrm; end if;
  end;
  resumen := resumen || 'rls Alma; ';

  -- 5. Andres: ve todas las marcas, la asistencia quedo por marcas, la pone a mano en 0.5. El dueno no marca.
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.attendance_marks m where m.restaurant_id = rid and m.day = hoy;
  if n <> 2 then raise exception 'Andres ve todas las marcas: %', n; end if;
  select a.points, a.source into r from public.attendance a where a.staff_id = alma_staff and a.day = hoy;
  if (r.points = 1 and r.source = 'marcas') is not true then raise exception 'asistencia por marcas: %', row_to_json(r); end if;
  update public.attendance a set points = 0.5, source = 'manual' where a.staff_id = alma_staff and a.day = hoy;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Andres no pudo poner la asistencia a mano'; end if;
  begin
    perform public.marcar_asistencia(rid, 'entrada');
    raise exception 'el dueno marco';
  exception when others then
    if sqlerrm <> 'No tienes asistencia en este restaurante' then raise exception 'dueno marca: %', sqlerrm; end if;
  end;
  select * into r from public.qr_asistencia(rid);
  if (r.codigo is not null and r.vence > now()) is not true then raise exception 'qr dueno: %', row_to_json(r); end if;
  resumen := resumen || 'Andres lee todo y pone manual; ';

  -- 6. Alma marca salida: lo manual gana.
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.marcar_asistencia(rid, 'salida');
  if (r.kind = 'salida' and r.points = 0.5) is not true then raise exception 'salida con manual: %', row_to_json(r); end if;
  begin
    perform public.marcar_asistencia(rid, 'salida');
    raise exception 'la salida doble no fallo';
  exception when others then
    if sqlerrm <> 'Ya marcaste tu salida hoy' then raise exception 'salida doble: %', sqlerrm; end if;
  end;
  reset role;
  select a.points, a.source into r from public.attendance a where a.staff_id = alma_staff and a.day = hoy;
  if (r.points = 0.5 and r.source = 'manual') is not true then raise exception 'manual se piso: %', row_to_json(r); end if;
  resumen := resumen || 'manual gana; ';

  -- 7. Horas -> puntos: entrada hace 7 h = 1, 4 h = 0.5, 2 h = 0; salida sin entrada = 1.
  for i in 1 .. array_length(horas, 1) loop
    reset role;
    delete from public.attendance_marks m where m.staff_id = alma_staff and m.day = hoy;
    delete from public.attendance a where a.staff_id = alma_staff and a.day = hoy;
    if horas[i] is not null then
      insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, result)
      values (rid, alma_staff, hoy, 'entrada', now() - make_interval(hours => horas[i]), 'gps', 'sin_gps');
    end if;
    set local role authenticated;
    select * into r from public.marcar_asistencia(rid, 'salida');
    if r.points is distinct from esperado[i] then
      raise exception 'salida con entrada de hace % h: % puntos (esperado %)', coalesce(horas[i]::text, 'ninguna'), r.points, esperado[i];
    end if;
  end loop;
  reset role;
  select a.points, a.source into r from public.attendance a where a.staff_id = alma_staff and a.day = hoy;
  if (r.points = 1 and r.source = 'marcas') is not true then raise exception 'salida sin entrada en attendance: %', row_to_json(r); end if;
  resumen := resumen || 'horas a puntos; ';

  -- 8. QR: minuto actual y anterior sirven (como anon), el de hace 2 minutos no.
  v_min := floor(extract(epoch from now()) / 60)::bigint;
  cod_actual := private.qr_codigo(rid, v_min);
  cod_anterior := private.qr_codigo(rid, v_min - 1);
  cod_viejo := private.qr_codigo(rid, v_min - 2);
  set local role anon;
  if public.pase_qr('olaf', cod_actual) is null then raise exception 'qr minuto actual'; end if;
  if public.pase_qr('olaf', cod_anterior) is null then raise exception 'qr minuto anterior'; end if;
  if public.pase_qr('olaf', cod_viejo) is not null then raise exception 'qr de hace 2 minutos'; end if;
  if public.pase_qr('olaf', 'nada') is not null or public.pase_qr('no-existe', cod_actual) is not null then
    raise exception 'qr basura';
  end if;
  pase := public.pase_qr('olaf', cod_actual);
  reset role;
  if private.pase_valido(pase, rid) is not true then raise exception 'pase bueno'; end if;
  if private.pase_valido(pase || '0', rid) is not false then raise exception 'pase alterado'; end if;
  if private.pase_valido(pase, otra_staff) is not false then raise exception 'pase con otro rid'; end if;
  select s.secret into secreto from private.qr_secrets s where s.restaurant_id = rid;
  v_exp := floor(extract(epoch from now()))::bigint - 1;
  if private.pase_valido(rid::text || '.' || v_exp || '.'
       || encode(extensions.hmac(rid::text || '.' || v_exp, secreto, 'sha256'), 'hex'), rid) is not false then
    raise exception 'pase vencido';
  end if;
  resumen := resumen || 'qr y pase; ';

  -- 9. GPS con ubicacion del restaurante (radio 100 por omision). 0.00036 grados al norte = 40 m; 0.00315 = 350 m.
  update public.restaurants set settings = settings || '{"asistencia":{"lat":19.4270,"lng":-99.1600}}' where id = rid;
  delete from public.attendance_marks m where m.staff_id = alma_staff and m.day = hoy;
  set local role authenticated;
  select * into r from public.marcar_asistencia(rid, 'entrada', 19.42736, -99.1600, 20);
  if (r.result = 'dentro' and r.distance_m = 40) is not true then raise exception 'gps 40 m: %', row_to_json(r); end if;
  select * into r from public.marcar_asistencia(rid, 'salida', 19.43015, -99.1600, 20);
  if (r.result = 'lejos' and r.distance_m = 350) is not true then raise exception 'gps 350 m: %', row_to_json(r); end if;
  reset role;
  delete from public.attendance_marks m where m.staff_id = alma_staff and m.day = hoy;
  set local role authenticated;
  select * into r from public.marcar_asistencia(rid, 'entrada', 19.42736, -99.1600, 600);
  if (r.result = 'sin_gps' and r.distance_m = 40) is not true then raise exception 'gps precision 600: %', row_to_json(r); end if;
  select * into r from public.marcar_asistencia(rid, 'salida', 19.42736, -99.1600, 20, pase);
  if (r.result = 'qr' and r.distance_m is null) is not true then raise exception 'pase con ubicacion: %', row_to_json(r); end if;
  reset role;
  select count(*) into n from public.attendance_marks m
  where m.staff_id = alma_staff and m.day = hoy and m.kind = 'entrada' and m.accuracy_m = 600 and m.distance_m = 40;
  if n <> 1 then raise exception 'precision 600 no guardada: %', n; end if;
  resumen := resumen || 'gps dentro, lejos, precision mala y pase; ';

  -- 10. mi_asistencia de Alma.
  set local role authenticated;
  if ((public.mi_asistencia(rid)->>'hoy')::date = hoy) is not true then raise exception 'mi_asistencia hoy'; end if;
  if jsonb_array_length(public.mi_asistencia(rid)->'semana') is distinct from 7 then raise exception 'mi_asistencia semana'; end if;
  if (jsonb_array_length(public.mi_asistencia(rid)->'marcas') >= 2) is not true then raise exception 'mi_asistencia marcas'; end if;
  reset role;
  resumen := resumen || 'mi_asistencia';

  raise exception 'OK: %', resumen;
end $$;
