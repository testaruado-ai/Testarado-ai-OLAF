-- Prueba de 0043. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Busca un día pasado con turnos en áreas de Tareas y sin resumen_tareas, le deja una extra sin hacer,
-- corre el aviso de las 10:30 del día siguiente y revisa que la url abra ese día en el área. Si no hay día así, lo dice.
do $$
declare
  rid uuid; tz text; d date; st uuid; ar text; n int; t text;
begin
  select id, coalesce(settings->>'timezone', 'America/Mexico_City') into rid, tz from public.restaurants where slug = 'olaf';
  select sh.day, s.id, s.area into d, st, ar
  from public.shifts sh join public.staff s on s.id = sh.staff_id
  where sh.restaurant_id = rid and s.area in ('sala', 'cocina', 'barra', 'loza') and sh.day < (now() at time zone tz)::date - 1
    and not exists (select 1 from public.notificaciones x where x.clave = 'resumen_tareas:' || rid || ':' || sh.day)
  order by sh.day desc limit 1;
  if d is null then raise exception 'OK: sin día de prueba (nada que revisar)'; end if;
  insert into public.task_extras (restaurant_id, day, staff_id, area, texto) values (rid, d, st, ar, 'Prueba 0043');
  perform private.recordatorios_tareas(((d + 1) + time '10:30') at time zone tz);
  select count(*), min(url) into n, t from public.notificaciones where clave = 'resumen_tareas:' || rid || ':' || d;
  if n = 0 then raise exception 'sin aviso con una extra pendiente el %', d; end if;
  if t !~ ('^/olaf/tareas\?area=(sala|cocina|barra|loza)&dia=' || d || '$') then raise exception 'url: %', t; end if;
  raise exception 'OK: % avisos del %, url %', n, d, t;
end;
$$;
