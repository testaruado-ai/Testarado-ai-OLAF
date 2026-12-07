-- Desde 0063 la nómina se firma sin esperar la propina: los casos de "Podrás firmar cuando se pague tu propina" ya no aplican.
-- Prueba de 0057. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Usa la semana del 6 de enero de 2020 (sin datos reales).
-- 1. Sin INE cargada, lo que escriba el empleado queda como "no_se_ve / Falta su INE"; con INE se guarda lo que manda, sin modelo.
-- 2. Una tarea extra que cambia de área deja señal en las dos áreas.
-- 3. En week_payments la señal de Finanzas corre antes que la de nómina.
do $$
declare
  rid uuid; sin_staff uuid; sin_user uuid; con_staff uuid; con_user uuid; rec uuid; x uuid; n int; r record;
  lunes date := date '2020-01-06'; t0 timestamptz; orden text; tpl uuid;
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select id, user_id into sin_staff, sin_user from public.staff where restaurant_id = rid and user_id is not null and ine_frente is null order by id limit 1;
  select id, user_id into con_staff, con_user from public.staff where restaurant_id = rid and user_id is not null and ine_frente is not null order by id limit 1;
  if rid is null or (sin_staff is null and con_staff is null) then raise exception 'faltan datos: restaurante o personal con usuario'; end if;
  if exists (select 1 from public.week_payments where restaurant_id = rid and week = lunes) then raise exception 'ya hay pagos en la semana del %', lunes; end if;

  -- 1. Sin INE.
  if sin_staff is not null then
    insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina, propina_paid_at, signed_at, signed_name)
      values (rid, lunes, sin_staff, 5, 0, 100, 0, now(), now(), 'prueba 0057') returning id into rec;
    perform set_config('request.jwt.claims', json_build_object('sub', sin_user, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.registrar_revision_firma(rec, 'se_parece', 'Coincide', 'modelo-inventado');
    reset role;
    select resultado, nota, modelo into r from public.firma_revisiones where week_payment_id = rec;
    if r.resultado is distinct from 'no_se_ve' or r.nota is distinct from 'Falta su INE' or r.modelo is not null then
      raise exception '1. sin INE quedó % / % / %', r.resultado, r.nota, r.modelo;
    end if;
  end if;
  -- Con INE: se guarda lo que manda, sin modelo (la ruta del dueño la vuelve a comparar).
  if con_staff is not null then
    insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina, propina_paid_at, signed_at, signed_name)
      values (rid, lunes, con_staff, 5, 0, 100, 0, now(), now(), 'prueba 0057') returning id into rec;
    perform set_config('request.jwt.claims', json_build_object('sub', con_user, 'role', 'authenticated')::text, true);
    set local role authenticated;
    perform public.registrar_revision_firma(rec, 'se_parece', 'Coincide', 'modelo-inventado');
    reset role;
    select resultado, nota, modelo into r from public.firma_revisiones where week_payment_id = rec;
    if r.resultado is distinct from 'se_parece' or r.nota is distinct from 'Coincide' or r.modelo is not null then
      raise exception '1. con INE quedó % / % / %', r.resultado, r.nota, r.modelo;
    end if;
  end if;

  -- 2. Tarea extra que pasa de cocina a sala.
  insert into public.task_extras (restaurant_id, day, staff_id, area, texto) values (rid, lunes, coalesce(sin_staff, con_staff), 'cocina', 'prueba 0057') returning id into x;
  t0 := clock_timestamp();
  update public.pulsos set at = t0 - interval '1 hour' where restaurant_id = rid and tema = 'tareas' and ambito in ('cocina', 'sala');
  update public.task_extras set area = 'sala' where id = x;
  select count(*) into n from public.pulsos where restaurant_id = rid and tema = 'tareas' and ambito in ('cocina', 'sala') and at >= t0 - interval '1 minute';
  if n <> 2 then raise exception '2. el cambio de área avisó a % de 2 áreas', n; end if;

  -- Marcar una tarea (task_checks) sigue dejando su señal con la función nueva.
  select id into tpl from public.task_templates where restaurant_id = rid and area = 'barra' and activa limit 1;
  if tpl is not null then
    update public.pulsos set at = t0 - interval '1 hour' where restaurant_id = rid and tema = 'tareas' and ambito = 'barra';
    insert into public.task_checks (restaurant_id, template_id, day, texto) values (rid, tpl, lunes, 'prueba 0057');
    select count(*) into n from public.pulsos where restaurant_id = rid and tema = 'tareas' and ambito = 'barra' and at >= t0 - interval '1 minute';
    if n <> 1 then raise exception '2. marcar una tarea de barra ya no deja señal'; end if;
  end if;

  -- 3. Orden de los triggers de la señal en week_payments.
  select string_agg(tgname, ' < ' order by tgname) into orden from pg_trigger where tgrelid = 'public.week_payments'::regclass and tgname like 'week_payments_pulso%';
  if orden is distinct from 'week_payments_pulso_finanzas < week_payments_pulso_nomina' then raise exception '3. orden: %', orden; end if;

  raise exception 'OK: 0057 firma sin INE, aviso a las dos áreas y orden de la señal';
end;
$$;
