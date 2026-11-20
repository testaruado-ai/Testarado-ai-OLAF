-- Prueba de 0017 avisos. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, despues de aplicar 0017. No sale nada por HTTP: desde 0021 los avisos con push encolan la llamada, pero el raise final la deshace.
-- Usa a Alma (personal, con staff ligado) y a Andres (dueno) del restaurante 'olaf'. Turno de prueba el 2026-11-20.
-- Sin assert: "if (...) is not true" tambien falla con null.
do $$
declare
  rid uuid;
  tz text;
  alma uuid;
  andres uuid;
  alma_staff uuid;
  alma_nombre text;
  duenos int;
  d date := '2026-11-20';
  wp uuid;
  mia uuid;
  ajena uuid;
  r record;
  n int;
  total int;
  ep text := 'https://push.example.com/prueba-0017';
  resumen text := '';
begin
  select x.id, coalesce(x.settings->>'timezone', 'America/Mexico_City') into rid, tz from public.restaurants x where x.slug = 'olaf';
  select m.user_id into alma from public.memberships m where m.restaurant_id = rid and m.username = 'alma';
  select m.user_id into andres from public.memberships m where m.restaurant_id = rid and m.username = 'andres' and m.role = 'dueno';
  select s.id, s.name into alma_staff, alma_nombre from public.staff s where s.restaurant_id = rid and s.user_id = alma;
  select count(*) into duenos from public.memberships m where m.restaurant_id = rid and m.role = 'dueno';
  if (rid is not null and alma is not null and andres is not null and alma_staff is not null and duenos >= 1) is not true then
    raise exception 'faltan datos demo';
  end if;

  -- Arranque limpio: modulo asistencia, cierre por omision (23:00), sin avisos, turnos, marcas ni asistencia de Alma esos dias.
  update public.restaurants set modules = array_append(modules, 'asistencia') where id = rid and not ('asistencia' = any(modules));
  update public.restaurants set settings = settings #- '{asistencia,cierre}' where id = rid;
  delete from public.notificaciones where user_id = alma or clave like ('%:' || alma_staff || ':%');
  delete from public.shifts where staff_id = alma_staff and day between d - 1 and d + 1;
  delete from public.attendance_marks where staff_id = alma_staff and day between d - 1 and d + 1;
  delete from public.attendance where staff_id = alma_staff and day between d - 1 and d + 1;
  delete from public.week_payments where staff_id = alma_staff and week = '2027-03-01';
  delete from public.push_subscriptions where endpoint = ep;

  -- 1. Texto de la semana.
  if (private.semana_texto('2026-11-09') = 'la semana del 9 al 15 de noviembre') is not true then
    raise exception 'semana mismo mes: %', private.semana_texto('2026-11-09');
  end if;
  if (private.semana_texto('2026-11-30') = 'la semana del 30 de noviembre al 6 de diciembre') is not true then
    raise exception 'semana entre meses: %', private.semana_texto('2026-11-30');
  end if;
  resumen := resumen || 'semana; ';

  -- 2. Recibo listo: un aviso a Alma, al celular, a su buzon.
  -- Desde 0030 el aviso "listo para firmar" es para el recibo con la propina ya pagada.
  insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina, propina_paid_at)
  values (rid, '2027-03-01', alma_staff, 6, 1, 1000, 100, now()) returning id into wp;
  select count(*) into n from public.notificaciones x where x.clave = 'recibo:' || wp;
  if n <> 1 then raise exception 'recibo listo: % avisos', n; end if;
  select * into r from public.notificaciones x where x.clave = 'recibo:' || wp;
  if (r.user_id = alma and r.restaurant_id = rid and r.tipo = 'recibo_listo' and r.push and r.url = '/olaf/buzon'
      and r.cuerpo = 'Tu recibo de la semana del 1 al 7 de marzo está listo para firmar.'
      and r.read_at is null and r.push_sent_at is null) is not true then
    raise exception 'recibo listo: %', row_to_json(r);
  end if;
  resumen := resumen || 'recibo listo; ';

  -- 3. Firma: un aviso a cada dueno (y a nadie mas), a Finanzas > Pagar.
  update public.week_payments set signed_at = now(), signed_name = 'Alma Prueba' where id = wp;
  select count(*) into n from public.notificaciones x
  where x.clave = 'firma:' || wp and x.tipo = 'recibo_firmado' and x.push and x.url = '/olaf/finanzas?seccion=pagar'
    and x.cuerpo = alma_nombre || ' firmó su recibo de la semana del 1 al 7 de marzo.'
    and x.user_id in (select m.user_id from public.memberships m where m.restaurant_id = rid and m.role = 'dueno');
  if n <> duenos then raise exception 'firma: % avisos (esperado %)', n, duenos; end if;
  select count(*) into n from public.notificaciones x where x.clave = 'firma:' || wp;
  if n <> duenos then raise exception 'firma a quien no es dueno: %', n; end if;
  select x.id into ajena from public.notificaciones x where x.user_id = andres and x.clave = 'firma:' || wp;
  resumen := resumen || 'firma a duenos; ';

  -- 4. Marcas: solo campanita, con la hora local y como se marco.
  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, distance_m, result) values
    (rid, alma_staff, d - 1, 'entrada', (d - 1 + time '15:01') at time zone tz, 'gps', null, 'sin_gps'),
    (rid, alma_staff, d - 1, 'salida', (d - 1 + time '22:59') at time zone tz, 'qr', null, 'qr'),
    (rid, alma_staff, d, 'entrada', (d + time '14:58') at time zone tz, 'gps', 40, 'dentro'),
    (rid, alma_staff, d, 'salida', (d + time '23:10') at time zone tz, 'gps', 350, 'lejos');
  select count(*) into n from public.notificaciones x
  where x.user_id = alma and x.tipo = 'marca' and not x.push and x.url = '/olaf/asistencia' and x.clave like 'marca:%'
    and x.cuerpo in ('Entrada registrada 15:01 · Sin GPS', 'Salida registrada 22:59 · con QR',
                     'Entrada registrada 14:58 · En el restaurante', 'Salida registrada 23:10 · Lejos del restaurante (350 m)');
  if n <> 4 then
    raise exception 'marcas: % de 4 (%)', n,
      (select string_agg(x.cuerpo, ' | ') from public.notificaciones x where x.user_id = alma and x.tipo = 'marca');
  end if;
  delete from public.attendance_marks where staff_id = alma_staff and day between d - 1 and d;
  resumen := resumen || 'marcas; ';

  -- 5. Entrada: turno 15:00-23:00. Ventana de 14:50 a 15:30.
  insert into public.shifts (restaurant_id, staff_id, day, starts_at, ends_at) values (rid, alma_staff, d, '15:00', '23:00');
  perform private.recordatorios((d + time '14:49') at time zone tz);
  select count(*) into n from public.notificaciones x where x.user_id = alma and x.tipo = 'entrada';
  if n <> 0 then raise exception 'entrada antes de la ventana: %', n; end if;
  perform private.recordatorios((d + time '14:52') at time zone tz);
  select count(*) into n from public.notificaciones x
  where x.user_id = alma and x.clave = 'entrada:' || alma_staff || ':' || d and x.tipo = 'entrada' and x.push
    and x.restaurant_id = rid and x.url = '/olaf/asistencia' and x.cuerpo = 'Marca tu entrada: hoy entras a las 15:00.';
  if n <> 1 then raise exception 'entrada 14:52: %', n; end if;
  perform private.recordatorios((d + time '14:57') at time zone tz);
  select count(*) into n from public.notificaciones x where x.user_id = alma and x.tipo = 'entrada';
  if n <> 1 then raise exception 'entrada 14:57 repitio: %', n; end if;
  delete from public.notificaciones x where x.user_id = alma and x.tipo = 'entrada';
  perform private.recordatorios((d + time '15:31') at time zone tz);
  select count(*) into n from public.notificaciones x where x.user_id = alma and x.tipo = 'entrada';
  if n <> 0 then raise exception 'entrada 15:31: %', n; end if;
  resumen := resumen || 'entrada en ventana; ';

  -- 6. Salida: con entrada marcada, en las 2 h despues de las 23:00.
  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, result)
  values (rid, alma_staff, d, 'entrada', (d + time '14:58') at time zone tz, 'gps', 'sin_gps');
  perform private.recordatorios((d + time '22:55') at time zone tz);
  select count(*) into n from public.notificaciones x where x.user_id = alma and x.tipo = 'salida';
  if n <> 0 then raise exception 'salida antes de la hora: %', n; end if;
  perform private.recordatorios((d + time '23:05') at time zone tz);
  select count(*) into n from public.notificaciones x
  where x.user_id = alma and x.clave = 'salida:' || alma_staff || ':' || d and x.tipo = 'salida' and x.push
    and x.url = '/olaf/asistencia' and x.cuerpo = '¿Ya marcaste tu salida?';
  if n <> 1 then raise exception 'salida 23:05: %', n; end if;
  delete from public.notificaciones x where x.user_id = alma and x.tipo = 'salida';
  perform private.recordatorios((d + 1 + time '01:10') at time zone tz);
  select count(*) into n from public.notificaciones x where x.user_id = alma and x.tipo = 'salida';
  if n <> 0 then raise exception 'salida despues de 2 h: %', n; end if;
  resumen := resumen || 'salida en ventana; ';

  -- 7. Sin salida: desde las 06:00 del dia siguiente, a Alma y a cada dueno. Dos vueltas seguidas no repiten.
  perform private.recordatorios((d + 1 + time '05:55') at time zone tz);
  select count(*) into n from public.notificaciones x where x.tipo in ('sin_salida', 'sin_salida_equipo') and x.clave like ('%:' || alma_staff || ':%');
  if n <> 0 then raise exception 'sin salida antes de las 06:00: %', n; end if;
  n := private.recordatorios((d + 1 + time '06:05') at time zone tz);
  if n < 1 + duenos then raise exception 'sin salida: la vuelta creo %', n; end if;
  select count(*) into n from public.notificaciones x
  where x.user_id = alma and x.clave = 'sin_salida:' || alma_staff || ':' || d and x.tipo = 'sin_salida' and x.push
    and x.url = '/olaf/asistencia' and x.cuerpo = 'No marcaste tu salida de ayer. Avísale a tu jefe.';
  if n <> 1 then raise exception 'sin salida a Alma: %', n; end if;
  select count(*) into n from public.notificaciones x
  where x.clave = 'sin_salida_equipo:' || x.user_id || ':' || alma_staff || ':' || d and x.tipo = 'sin_salida_equipo' and x.push
    and x.url = '/olaf/finanzas?seccion=asistencia' and x.cuerpo = alma_nombre || ' no marcó su salida ayer.'
    and x.user_id in (select m.user_id from public.memberships m where m.restaurant_id = rid and m.role = 'dueno');
  if n <> duenos then raise exception 'sin salida a duenos: % (esperado %)', n, duenos; end if;
  select count(*) into total from public.notificaciones;
  n := private.recordatorios((d + 1 + time '06:05') at time zone tz);
  if n <> 0 or (select count(*) from public.notificaciones) <> total then raise exception 'segunda vuelta repitio: %', n; end if;
  -- Con salida marcada no hay "sin salida".
  delete from public.notificaciones where user_id = alma or clave like ('%:' || alma_staff || ':%');
  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, result)
  values (rid, alma_staff, d, 'salida', (d + time '23:20') at time zone tz, 'gps', 'sin_gps');
  perform private.recordatorios((d + 1 + time '06:05') at time zone tz);
  select count(*) into n from public.notificaciones x where x.tipo in ('sin_salida', 'sin_salida_equipo') and x.clave like ('%:' || alma_staff || ':%');
  if n <> 0 then raise exception 'sin salida con salida marcada: %', n; end if;
  resumen := resumen || 'sin salida y sin repetir; ';

  -- 8. Dia capturado a mano: ni entrada, ni salida, ni sin salida.
  delete from public.notificaciones where user_id = alma or clave like ('%:' || alma_staff || ':%');
  delete from public.attendance_marks where staff_id = alma_staff and day = d;
  insert into public.attendance (restaurant_id, staff_id, day, points, source) values (rid, alma_staff, d, 1, 'manual');
  perform private.recordatorios((d + time '14:52') at time zone tz);
  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, result)
  values (rid, alma_staff, d, 'entrada', (d + time '14:58') at time zone tz, 'gps', 'sin_gps');
  perform private.recordatorios((d + time '23:05') at time zone tz);
  perform private.recordatorios((d + 1 + time '06:05') at time zone tz);
  select count(*) into n from public.notificaciones x where x.tipo <> 'marca' and (x.user_id = alma or x.clave like ('%:' || alma_staff || ':%'));
  if n <> 0 then raise exception 'dia manual con avisos: %', n; end if;
  delete from public.attendance where staff_id = alma_staff and day = d;
  resumen := resumen || 'dia manual; ';

  -- 9. Sin turno (descanso): ni entrada ni salida.
  delete from public.shifts where staff_id = alma_staff and day = d;
  delete from public.attendance_marks where staff_id = alma_staff and day = d;
  perform private.recordatorios((d + time '14:52') at time zone tz);
  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, result)
  values (rid, alma_staff, d, 'entrada', (d + time '14:58') at time zone tz, 'gps', 'sin_gps');
  perform private.recordatorios((d + time '23:05') at time zone tz);
  select count(*) into n from public.notificaciones x where x.user_id = alma and x.tipo in ('entrada', 'salida');
  if n <> 0 then raise exception 'sin turno con avisos: %', n; end if;
  resumen := resumen || 'sin turno; ';

  -- 10. Turno de cierre: 23:00 por omision; con cierre 01:00 la salida es la 01:00 del dia siguiente y cuenta para el turno.
  insert into public.shifts (restaurant_id, staff_id, day, starts_at, ends_at) values (rid, alma_staff, d, '15:00', null);
  perform private.recordatorios((d + time '23:05') at time zone tz);
  select count(*) into n from public.notificaciones x where x.user_id = alma and x.clave = 'salida:' || alma_staff || ':' || d;
  if n <> 1 then raise exception 'cierre por omision 23:00: %', n; end if;
  delete from public.notificaciones x where x.user_id = alma and x.tipo = 'salida';
  update public.restaurants
  set settings = jsonb_set(settings, '{asistencia}', coalesce(settings->'asistencia', '{}'::jsonb) || '{"cierre":"01:00"}')
  where id = rid;
  perform private.recordatorios((d + time '23:05') at time zone tz);
  select count(*) into n from public.notificaciones x where x.user_id = alma and x.tipo = 'salida';
  if n <> 0 then raise exception 'cierre 01:00 aviso a las 23:05: %', n; end if;
  perform private.recordatorios((d + 1 + time '01:03') at time zone tz);
  select count(*) into n from public.notificaciones x where x.user_id = alma and x.clave = 'salida:' || alma_staff || ':' || d;
  if n <> 1 then raise exception 'cierre 01:00 a la 01:03: %', n; end if;
  resumen := resumen || 'cierre despues de medianoche; ';

  -- 11. RLS: Alma solo ve y marca leidos los suyos; no escribe nada mas.
  select x.id into mia from public.notificaciones x where x.user_id = alma limit 1;
  if (mia is not null and ajena is not null) is not true then raise exception 'faltan avisos para rls'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.notificaciones x where x.user_id <> alma;
  if n <> 0 then raise exception 'Alma ve avisos ajenos: %', n; end if;
  update public.notificaciones x set read_at = now() where x.id = ajena;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Alma marco leido uno ajeno'; end if;
  update public.notificaciones x set read_at = now() where x.id = mia;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Alma no pudo marcar leido el suyo'; end if;
  begin
    update public.notificaciones x set cuerpo = 'otro' where x.id = mia;
    raise exception 'Alma cambio el texto';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
    values (rid, alma, 'marca', 'x', 'x', '/olaf', 'falsa', false);
    raise exception 'Alma inserto un aviso';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.notificaciones x where x.id = mia;
    raise exception 'Alma borro un aviso';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.recordatorios();
    raise exception 'Alma corrio recordatorios';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.avisar(rid, andres, 'marca', 'x', 'x', '/olaf', 'falsa', false);
    raise exception 'Alma uso avisar';
  exception when insufficient_privilege then null;
  end;
  resumen := resumen || 'rls avisos; ';

  -- 12. Suscripciones: Alma guarda la suya; no puede guardar una a nombre de otro; el mismo celular con Andres pasa a Andres.
  begin
    perform public.guardar_suscripcion('http://push.example.com/x', 'k', 'a');
    raise exception 'suscripcion sin https';
  exception when others then
    if sqlerrm <> 'Suscripción no válida' then raise exception 'suscripcion sin https: %', sqlerrm; end if;
  end;
  perform public.guardar_suscripcion(ep, 'p256dh-alma', 'auth-alma');
  select count(*) into n from public.push_subscriptions x where x.endpoint = ep;
  if n <> 1 then raise exception 'Alma no ve su suscripcion: %', n; end if;
  begin
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values (andres, ep || '-ajena', 'k', 'a');
    raise exception 'Alma suscribio a otra cuenta';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.push_subscriptions x where x.endpoint = ep;
  if n <> 0 then raise exception 'Andres ve la suscripcion de Alma'; end if;
  select count(*) into n from public.notificaciones x where x.id = mia;
  if n <> 0 then raise exception 'Andres ve avisos de Alma'; end if;
  perform public.guardar_suscripcion(ep, 'p256dh-andres', 'auth-andres');
  reset role;
  select * into r from public.push_subscriptions x where x.endpoint = ep;
  if (r.user_id = andres and r.p256dh = 'p256dh-andres' and r.auth = 'auth-andres') is not true then
    raise exception 'suscripcion no paso a Andres: %', row_to_json(r);
  end if;
  if (select x.read_at from public.notificaciones x where x.id = ajena) is not null then raise exception 'aviso ajeno quedo leido'; end if;
  if (select x.read_at from public.notificaciones x where x.id = mia) is null then raise exception 'aviso propio no quedo leido'; end if;
  set local role anon;
  begin
    perform count(*) from public.notificaciones;
    raise exception 'anon leyo avisos';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.guardar_suscripcion(ep, 'k', 'a');
    raise exception 'anon guardo suscripcion';
  exception when insufficient_privilege then null;
  end;
  reset role;
  resumen := resumen || 'suscripciones';

  raise exception 'OK: %', resumen;
end $$;
