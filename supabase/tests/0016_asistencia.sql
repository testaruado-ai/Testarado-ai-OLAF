-- Prueba de 0016 ajustes de asistencia. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, despues de aplicar 0015 y 0016. Usa a Alma (personal) del restaurante 'olaf'.
-- Sin assert: "if (...) is not true" tambien falla con null.
do $$
declare
  rid uuid;
  tz text;
  hoy date;
  alma uuid;
  alma_staff uuid;
  r record;
  n int;
  resumen text := '';
begin
  select x.id, coalesce(x.settings->>'timezone', 'America/Mexico_City') into rid, tz from public.restaurants x where x.slug = 'olaf';
  select m.user_id into alma from public.memberships m where m.restaurant_id = rid and m.username = 'alma';
  select s.id into alma_staff from public.staff s where s.restaurant_id = rid and s.user_id = alma;
  if (rid is not null and alma is not null and alma_staff is not null) is not true then
    raise exception 'faltan datos demo';
  end if;
  hoy := private.dia_laboral(now(), tz);

  -- Arranque limpio: ubicacion del restaurante, sin marcas ni asistencia de Alma hoy.
  update public.restaurants set settings = settings || '{"asistencia":{"lat":19.4270,"lng":-99.1600}}' where id = rid;
  delete from public.attendance_marks where staff_id = alma_staff and day = hoy;
  delete from public.attendance where staff_id = alma_staff and day = hoy;

  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1. A ~350 m con precision 400: la precision descuenta como mucho un radio (100), asi que sigue lejos.
  select * into r from public.marcar_asistencia(rid, 'entrada', 19.43015, -99.1600, 400);
  if (r.result = 'lejos' and r.distance_m = 350) is not true then raise exception 'lejos con precision 400: %', row_to_json(r); end if;
  resumen := resumen || 'tope de precision; ';

  -- 2. Sin precision: accuracy_m queda null (no 0) y dentro a ~40 m.
  reset role;
  delete from public.attendance_marks where staff_id = alma_staff and day = hoy;
  delete from public.attendance where staff_id = alma_staff and day = hoy;
  set local role authenticated;
  select * into r from public.marcar_asistencia(rid, 'entrada', 19.42736, -99.1600);
  if (r.result = 'dentro' and r.distance_m = 40) is not true then raise exception 'dentro sin precision: %', row_to_json(r); end if;
  reset role;
  select count(*) into n from public.attendance_marks m
  where m.staff_id = alma_staff and m.day = hoy and m.kind = 'entrada' and m.accuracy_m is null;
  if n <> 1 then raise exception 'accuracy_m debia ser null: %', n; end if;
  resumen := resumen || 'accuracy null; ';

  -- 3. mi_asistencia trae distance_m en las marcas.
  set local role authenticated;
  select count(*) into n
  from jsonb_array_elements(public.mi_asistencia(rid)->'marcas') x
  where x->>'kind' = 'entrada' and (x->>'distance_m')::int = 40;
  reset role;
  if n <> 1 then raise exception 'mi_asistencia sin distance_m: %', n; end if;
  resumen := resumen || 'mi_asistencia distance_m';

  raise exception 'OK: %', resumen;
end $$;
