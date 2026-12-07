-- Prueba de 0064. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Antes de aplicar: 0064 y este bloque van juntos dentro de un solo do, o entre begin y rollback. Pegar 0064 arriba en un
-- cliente con autocommit la APLICA de verdad y solo se deshace el do. Después de aplicar: correr solo este bloque.
-- Datos: Olaf (cierra el lunes), un dueño y un empleado activo con cuenta que no sea dueño ni Soporte. Pagos, asistencia,
-- turnos y ajuste de prueba en enero de 2025 (lunes 6, 13, 20 y 27), donde no hay reales, y en una semana 4 semanas
-- adelante (caso 10). "Sin RLS" = como superusuario.
-- 1. Sin firmar, mis_recibos da la asistencia de las tablas; si cambia una asistencia, da la nueva.
-- 2. Al firmar la nómina se guardan signed_asistencia, signed_turnos y signed_ajuste, iguales a lo que mis_recibos daba justo antes.
-- 3. Ya firmada, se mueve una falta (se quita un día y se agrega otro, mismo total) y cambia el ajuste: mis_recibos sigue
--    dando los días firmados.
-- 4. Sin turnos esa semana, signed_turnos son los días abiertos (sin el lunes; esperado calculado de closed_weekdays). Sin
--    asistencia, signed_asistencia es '[]', y '[]' es foto: una asistencia agregada después no sale en mis_recibos.
-- 6. Firmar la propina con la nómina sin firmar no guarda foto (va antes del 5: misma fila).
-- 5. Con dos turnos en la semana, signed_turnos son esos dos días.
-- 7. Con la nómina firmada, cambiar signed_asistencia (sin RLS) truena: Ese recibo ya está firmado.
-- 8. El dueño (RLS) no inserta un pago que ya trae signed_asistencia.
-- 9. Una sola firmar_recibo y una sola mis_recibos; anon no las ejecuta y authenticated sí.
-- 10. Semana sin cerrar (en el futuro): firmar la nómina no guarda foto y mis_recibos sigue con las tablas.
do $$
declare
  rid uuid; soporte jsonb; cerrados int[]; dueno uuid; emp uuid; sid uuid;
  wa date := '2025-01-06'; wb date := '2025-01-13'; wc date := '2025-01-20'; wd date := '2025-01-27';
  wf date := (date_trunc('week', now()) + interval '4 weeks')::date;
  pa uuid; pb uuid; pc uuid; pf uuid; fn text; esperado jsonb; antes record; r record;
  resumen text := '';
begin
  select id, coalesce(settings->'sin_asistente', '[]'::jsonb),
         array(select (jsonb_array_elements_text(coalesce(settings->'closed_weekdays', '[]'::jsonb)))::int)
    into rid, soporte, cerrados
  from public.restaurants where slug = 'olaf';
  select m.user_id into dueno from public.memberships m where m.restaurant_id = rid and m.role = 'dueno' limit 1;
  select s.id, s.user_id into sid, emp
  from public.staff s
  where s.restaurant_id = rid and s.active and s.user_id is not null and not (soporte ? s.user_id::text)
    and not exists (select 1 from public.memberships m where m.restaurant_id = rid and m.user_id = s.user_id and m.role = 'dueno')
  order by s.id limit 1;
  if (rid is not null and dueno is not null and emp is not null) is not true then raise exception 'faltan datos demo'; end if;
  if not (1 = any (cerrados)) then raise exception 'faltan datos demo: Olaf ya no cierra el lunes (closed_weekdays %)', cerrados; end if;
  if exists (select 1 from public.week_payments where restaurant_id = rid and (week between wa and wd or week = wf))
     or exists (select 1 from public.attendance where staff_id = sid and (day between wa and wd + 6 or day between wf and wf + 6))
     or exists (select 1 from public.shifts where staff_id = sid and (day between wa and wd + 6 or day between wf and wf + 6))
     or exists (select 1 from public.attendance_adjust where staff_id = sid and (week between wa and wd or week = wf)) then
    raise exception 'ya hay pagos, asistencia, turnos o ajuste reales en enero de 2025 o en la semana del %', wf;
  end if;
  fn := rid || '/' || emp || '/' || gen_random_uuid() || '.png';
  insert into storage.objects (bucket_id, name, owner_id) values ('firmas', fn, emp::text);

  -- Semana A: martes, miércoles y viernes completos, sábado medio, jueves falta; turnos de martes a sábado; ajuste +0.5.
  insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina, sueldo_semanal, pago_fijo)
  values (rid, wa, sid, 4, 0, 2000, 0, 3500, false) returning id into pa;
  insert into public.attendance (restaurant_id, staff_id, day, points)
  values (rid, sid, wa + 1, 1), (rid, sid, wa + 2, 1), (rid, sid, wa + 4, 1), (rid, sid, wa + 5, 0.5);
  insert into public.shifts (restaurant_id, staff_id, day, starts_at)
  select rid, sid, wa + i, time '13:00' from generate_series(1, 5) i;
  insert into public.attendance_adjust (restaurant_id, week, staff_id, delta) values (rid, wa, sid, 0.5);

  -- 1
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.mis_recibos() m where m.id = pa;
  reset role;
  esperado := jsonb_build_array(jsonb_build_object('day', wa + 1, 'points', 1), jsonb_build_object('day', wa + 2, 'points', 1),
                                jsonb_build_object('day', wa + 4, 'points', 1), jsonb_build_object('day', wa + 5, 'points', 0.5));
  if r.asistencia is distinct from esperado then raise exception '1. sin firmar dio %', r.asistencia; end if;
  update public.attendance set points = 0.5 where staff_id = sid and day = wa + 1;
  set local role authenticated;
  select * into antes from public.mis_recibos() m where m.id = pa;
  reset role;
  if not (antes.asistencia @> jsonb_build_array(jsonb_build_object('day', wa + 1, 'points', 0.5))) then
    raise exception '1. no dio la asistencia cambiada: %', antes.asistencia;
  end if;
  resumen := resumen || 'sin firmar, de las tablas ok; ';

  -- 2: antes = lo que mis_recibos daba justo antes de firmar.
  if jsonb_array_length(antes.turnos) <> 5 or antes.ajuste <> 0.5 then
    raise exception '2. antes de firmar: turnos % ajuste %', antes.turnos, antes.ajuste;
  end if;
  set local role authenticated;
  perform * from public.firmar_recibo(pa, null, fn);
  reset role;
  select * into r from public.week_payments where id = pa;
  if (r.signed_asistencia = antes.asistencia and r.signed_turnos = antes.turnos and r.signed_ajuste = antes.ajuste) is not true then
    raise exception '2. foto % / % / %, antes % / % / %', r.signed_asistencia, r.signed_turnos, r.signed_ajuste,
      antes.asistencia, antes.turnos, antes.ajuste;
  end if;
  resumen := resumen || 'foto al firmar ok; ';

  -- 3: la falta pasa del jueves al miércoles (mismo total) y el ajuste cambia.
  delete from public.attendance where staff_id = sid and day = wa + 2;
  insert into public.attendance (restaurant_id, staff_id, day, points) values (rid, sid, wa + 3, 1);
  update public.attendance_adjust set delta = -1 where staff_id = sid and week = wa;
  set local role authenticated;
  select * into r from public.mis_recibos() m where m.id = pa;
  reset role;
  if (r.asistencia = antes.asistencia and r.turnos = antes.turnos and r.ajuste = antes.ajuste) is not true then
    raise exception '3. ya firmado dio % / % / %', r.asistencia, r.turnos, r.ajuste;
  end if;
  resumen := resumen || 'firmado no cambia ok; ';

  -- 4
  insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina, sueldo_semanal, pago_fijo)
  values (rid, wb, sid, 0, 0, 0, 0, 3500, false) returning id into pb;
  set local role authenticated;
  perform * from public.firmar_recibo(pb, null, fn);
  reset role;
  select jsonb_agg(wb + i order by i) into esperado from generate_series(0, 6) i
  where not (extract(isodow from wb + i)::int = any (cerrados));
  select * into r from public.week_payments where id = pb;
  if r.signed_turnos is distinct from esperado or r.signed_turnos ? to_char(wb, 'YYYY-MM-DD') then
    raise exception '4. sin turnos guardó %, se esperaba %', r.signed_turnos, esperado;
  end if;
  if r.signed_asistencia is distinct from '[]'::jsonb or r.signed_ajuste is distinct from 0 then
    raise exception '4. sin asistencia guardó % / %', r.signed_asistencia, r.signed_ajuste;
  end if;
  insert into public.attendance (restaurant_id, staff_id, day, points) values (rid, sid, wb + 2, 1);
  set local role authenticated;
  select * into r from public.mis_recibos() m where m.id = pb;
  reset role;
  if r.asistencia is distinct from '[]'::jsonb then raise exception '4. la foto vacía no se usó: %', r.asistencia; end if;
  resumen := resumen || 'sin turnos, días abiertos ok; ';

  -- 6 (antes del 5: misma fila, la nómina todavía sin firmar)
  insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina, sueldo_semanal, pago_fijo, propina_paid_at)
  values (rid, wc, sid, 2, 2, 1000, 100, 3500, false, now()) returning id into pc;
  insert into public.shifts (restaurant_id, staff_id, day, starts_at) values (rid, sid, wc + 2, time '13:00'), (rid, sid, wc + 4, time '13:00');
  set local role authenticated;
  perform * from public.firmar_recibo(pc, null, fn, 'propina');
  reset role;
  select * into r from public.week_payments where id = pc;
  if r.propina_signed_at is null or r.signed_asistencia is not null or r.signed_turnos is not null or r.signed_ajuste is not null then
    raise exception '6. firmar la propina: firmada % foto % / % / %', r.propina_signed_at, r.signed_asistencia, r.signed_turnos, r.signed_ajuste;
  end if;
  resumen := resumen || 'propina sin foto ok; ';

  -- 5
  set local role authenticated;
  perform * from public.firmar_recibo(pc, null, fn);
  reset role;
  select * into r from public.week_payments where id = pc;
  if r.signed_turnos is distinct from jsonb_build_array(wc + 2, wc + 4) then raise exception '5. con dos turnos guardó %', r.signed_turnos; end if;
  resumen := resumen || 'turnos de la semana ok; ';

  -- 7
  begin
    update public.week_payments set signed_asistencia = '[]'::jsonb where id = pa;
    raise exception '7. cambió la foto de una nómina firmada';
  exception when raise_exception then
    if sqlerrm <> 'Ese recibo ya está firmado' then raise; end if;
  end;
  resumen := resumen || 'foto fija ok; ';

  -- 8
  perform set_config('request.jwt.claims', json_build_object('sub', dueno, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina, signed_asistencia)
    values (rid, wd, sid, 6, 0, 3000, 0, '[]'::jsonb);
    raise exception '8. el dueño insertó un pago con foto';
  exception when insufficient_privilege then null;
  end;
  reset role;
  resumen := resumen || 'insert con foto rechazado ok; ';

  -- 9
  if (select count(*) from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname in ('firmar_recibo', 'mis_recibos')
        and not has_function_privilege('anon', p.oid, 'execute')
        and has_function_privilege('authenticated', p.oid, 'execute')) <> 2
     or (select count(*) from pg_proc p
         where p.pronamespace = 'public'::regnamespace and p.proname in ('firmar_recibo', 'mis_recibos')) <> 2 then
    raise exception '9. firmar_recibo y mis_recibos: sobrecargas o permisos';
  end if;
  resumen := resumen || 'permisos ok; ';

  -- 10: semana sin cerrar, con asistencia y turnos de sus primeros días (como un pago hecho a media semana).
  insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina, sueldo_semanal, pago_fijo)
  values (rid, wf, sid, 2, 0, 1000, 0, 3500, false) returning id into pf;
  insert into public.attendance (restaurant_id, staff_id, day, points) values (rid, sid, wf + 1, 1), (rid, sid, wf + 2, 1);
  insert into public.shifts (restaurant_id, staff_id, day, starts_at)
  select rid, sid, wf + i, time '13:00' from generate_series(1, 5) i;
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform * from public.firmar_recibo(pf, null, fn);
  reset role;
  select * into r from public.week_payments where id = pf;
  if r.signed_at is null or r.signed_asistencia is not null or r.signed_turnos is not null or r.signed_ajuste is not null then
    raise exception '10. semana sin cerrar: firmada % foto % / % / %', r.signed_at, r.signed_asistencia, r.signed_turnos, r.signed_ajuste;
  end if;
  update public.attendance set points = 0.5 where staff_id = sid and day = wf + 2;
  set local role authenticated;
  select * into r from public.mis_recibos() m where m.id = pf;
  reset role;
  if not (r.asistencia @> jsonb_build_array(jsonb_build_object('day', wf + 2, 'points', 0.5))) then
    raise exception '10. sin foto no dio la asistencia de las tablas: %', r.asistencia;
  end if;
  resumen := resumen || 'semana sin cerrar sin foto ok';

  raise exception 'OK: %', resumen;
end;
$$;
