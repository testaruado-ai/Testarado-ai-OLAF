-- Prueba de 0063. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Antes de aplicar: 0063 y este bloque van juntos dentro de un solo do, o entre begin y rollback. Pegar 0063 arriba en un
-- cliente con autocommit la APLICA de verdad y solo se deshace el do. Después de aplicar: correr solo este bloque.
-- El caso 1 sigue valiendo después de aplicada 0063 mientras los sueldos se editen desde cualquiera de las dos apps: el
-- trigger staff_sueldo_en_sync mantiene weekly_salary = round(monthly_salary / 4, 2).
-- Datos: Olaf, un dueño que no sea Soporte y un empleado activo con cuenta y propina. Pagos en enero de 2025 (lunes 6, 13,
-- 20 y 27), donde no hay reales. "Sin RLS" = como superusuario: la RLS no aplica, los triggers sí.
-- 1. Sueldo: staff.weekly_salary = monthly_salary ÷ 4 para todos.
-- 2. mis_recibos: la propina sale null hasta que se paga; ya no manda bolsa, puntos ni sueldo.
-- 3. La nómina se firma con la propina sin pagar (con tres argumentos, como la app de hoy); la propina sigue sin firmar.
-- 4. La nómina no se firma dos veces.
-- 5. La propina sin pagar no se firma (tampoco pasa ine_para_firmar).
-- 6. Con la nómina firmada, el dueño todavía paga la propina, la desmarca y la vuelve a marcar (RLS, 1 fila cada vez).
-- 7. Con la nómina firmada, la nómina no cambia ni el pago se borra (sin RLS).
-- 8. Con un monto distinto del de la fila (100 contra 120) no firma: Tu recibo cambió, ábrelo de nuevo. Con 120 el
--    empleado firma la propina; la firma de nómina no cambia. No se firma dos veces.
-- 9. Con la propina firmada, la propina no cambia: sin RLS truena y por RLS el dueño cambia 0 filas.
-- 10. Propina firmada y nómina sin firmar: el pago no se borra (RLS ni sin RLS) y la nómina sí se firma.
-- 11. Una revisión por pago y tipo; la propina sin firmar no se revisa (va justo después del 4 y 5, con la nómina ya
--     firmada) y la segunda de la propina no entra.
-- 12. Avisos: recibo de nómina y de propina listos al empleado; las dos firmas al dueño, con claves distintas.
-- 13. Propina 0: nace pagada, no se firma (tampoco pasa ine_para_firmar) y no avisa, ni al desmarcarla y volver a marcarla.
-- 14. El dueño no inserta un pago con la propina firmada.
-- 15. Permisos: anon no ejecuta las cuatro funciones, authenticated sí, y no quedan sobrecargas viejas.
-- 16. firmar_recibo con un tipo que no existe: Recibo inválido.
-- 17. Sueldo en sync (sin RLS, en el staff del empleado): semanal 3500 deja mensual 14000; mensual 10000 deja semanal 2500;
--     al regresar el semanal original, el mensual queda en semanal × 4.
do $$
declare
  rid uuid; soporte jsonb; dueno uuid; emp uuid; sid uuid; sname text; nombre text;
  w1 date := '2025-01-06'; w2 date := '2025-01-13'; w3 date := '2025-01-20'; w4 date := '2025-01-27';
  p1 uuid; p2 uuid; p3 uuid; fn text; fp text; t1 timestamptz; t text; n int; r record; sem0 numeric; mes0 numeric;
  resumen text := '';
begin
  select id, coalesce(settings->'sin_asistente', '[]'::jsonb) into rid, soporte from public.restaurants where slug = 'olaf';
  -- Un dueño que no sea Soporte (a Soporte el trigger de 0042 no le guarda avisos).
  select m.user_id into dueno from public.memberships m
  where m.restaurant_id = rid and m.role = 'dueno' and not (soporte ? m.user_id::text)
  limit 1;
  select s.id, s.user_id, s.name, private.nombre_completo(s) into sid, emp, sname, nombre
  from public.staff s
  where s.restaurant_id = rid and s.active and s.gets_tips and s.user_id is not null and not (soporte ? s.user_id::text)
    and not exists (select 1 from public.memberships m where m.restaurant_id = rid and m.user_id = s.user_id and m.role = 'dueno')
  order by s.id limit 1;
  if (rid is not null and dueno is not null and emp is not null) is not true then raise exception 'faltan datos demo'; end if;
  if exists (select 1 from public.week_payments where restaurant_id = rid and week between w1 and w4) then
    raise exception 'ya hay pagos en enero de 2025';
  end if;
  -- Firmas dibujadas ya subidas por el empleado: una para la nómina y otra para la propina.
  fn := rid || '/' || emp || '/' || gen_random_uuid() || '.png';
  fp := rid || '/' || emp || '/' || gen_random_uuid() || '.png';
  insert into storage.objects (bucket_id, name, owner_id) values ('firmas', fn, emp::text), ('firmas', fp, emp::text);

  -- 1
  select count(*) into n from public.staff where weekly_salary is distinct from round(monthly_salary / 4, 2);
  if n <> 0 then raise exception '1. % personas con el sueldo semanal distinto del mensual ÷ 4', n; end if;
  resumen := resumen || 'sueldo ÷ 4 ok; ';

  -- 2
  perform set_config('request.jwt.claims', json_build_object('sub', dueno, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina, sueldo_semanal, pago_fijo, bolsa, puntos_total)
  values (rid, w1, sid, 6, 7, 3000, 100, 3500, false, 1000, 70) returning id into p1;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.mis_recibos() m where m.id = p1;
  reset role;
  if (r.id = p1 and r.propina is null and r.propina_pagada = false) is not true then
    raise exception '2. mis_recibos con la propina sin pagar: %', row_to_json(r);
  end if;
  t := pg_get_function_result('public.mis_recibos()'::regprocedure);
  if t ~ '(bolsa|puntos|sueldo)' then raise exception '2. mis_recibos todavía manda: %', t; end if;
  resumen := resumen || 'mis_recibos sin detalle ok; ';

  -- 3
  set local role authenticated;
  perform * from public.firmar_recibo(p1, null, fn);
  reset role;
  select * into r from public.week_payments where id = p1;
  if (r.signed_at is not null and r.signed_firma = fn and r.signed_name = nombre and r.propina_signed_at is null) is not true then
    raise exception '3. nómina: % / % / % / propina %', r.signed_at, r.signed_firma, r.signed_name, r.propina_signed_at;
  end if;
  t1 := r.signed_at;
  resumen := resumen || 'nómina sin esperar la propina ok; ';

  -- 4 y 5
  set local role authenticated;
  begin
    perform * from public.firmar_recibo(p1, null, fn, 'nomina');
    raise exception '4. firmó la nómina dos veces';
  exception when raise_exception then
    if sqlerrm <> 'Ese recibo ya está firmado' then raise; end if;
  end;
  begin
    perform * from public.firmar_recibo(p1, null, fp, 'propina');
    raise exception '5. firmó la propina sin pagar';
  exception when raise_exception then
    if sqlerrm <> 'Tu propina todavía no se paga' then raise; end if;
  end;
  begin
    perform public.ine_para_firmar(p1, 'propina');
    raise exception '5. ine_para_firmar con la propina sin pagar';
  exception when raise_exception then
    if sqlerrm <> 'Tu propina todavía no se paga' then raise; end if;
  end;
  resumen := resumen || 'no firma dos veces ni la propina sin pagar ok; ';
  -- 11 (parte): nómina firmada y propina sin firmar.
  begin
    perform public.registrar_revision_firma(p1, 'se_parece', 'Coincide', null, 'propina');
    raise exception '11. revisó la firma de una propina sin firmar';
  exception when raise_exception then
    if sqlerrm <> 'Ese recibo no está firmado' then raise; end if;
  end;
  reset role;

  -- 6: paga, desmarca y vuelve a marcar; queda pagada con 120 para los casos 8, 9 y 12.
  perform set_config('request.jwt.claims', json_build_object('sub', dueno, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.week_payments set propina = 120, bolsa = 1200, puntos = 7, puntos_total = 70, propina_paid_at = now() where id = p1;
  get diagnostics n = row_count;
  if n <> 1 then raise exception '6. el dueño pagó la propina con la nómina firmada: % filas', n; end if;
  update public.week_payments set propina_paid_at = null where id = p1;
  get diagnostics n = row_count;
  if n <> 1 then raise exception '6. el dueño desmarcó la propina con la nómina firmada: % filas', n; end if;
  update public.week_payments set propina_paid_at = now() where id = p1;
  get diagnostics n = row_count;
  if n <> 1 then raise exception '6. el dueño volvió a marcar la propina con la nómina firmada: % filas', n; end if;
  reset role;
  resumen := resumen || 'propina se paga, desmarca y marca con la nómina firmada ok; ';

  -- 7
  begin
    update public.week_payments set nomina = nomina + 1 where id = p1;
    raise exception '7. cambió la nómina firmada';
  exception when raise_exception then
    if sqlerrm <> 'Ese recibo ya está firmado' then raise; end if;
  end;
  begin
    delete from public.week_payments where id = p1;
    raise exception '7. borró el pago con la nómina firmada';
  exception when raise_exception then
    if sqlerrm <> 'Ese recibo ya está firmado' then raise; end if;
  end;
  resumen := resumen || 'nómina firmada fija ok; ';

  -- 8: la propina vale 120; la persona vio 100.
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.firmar_recibo(p1, null, fp, 'propina', 100);
    raise exception '8. firmó la propina con un monto que ya no es';
  exception when raise_exception then
    if sqlerrm <> 'Tu recibo cambió, ábrelo de nuevo' then raise; end if;
  end;
  reset role;
  if (select propina_signed_at from public.week_payments where id = p1) is not null then
    raise exception '8. quedó firmada la propina con el monto viejo';
  end if;
  set local role authenticated;
  select * into r from public.firmar_recibo(p1, null, fp, 'propina', 120);
  begin
    perform * from public.firmar_recibo(p1, null, fp, 'propina');
    raise exception '8. firmó la propina dos veces';
  exception when raise_exception then
    if sqlerrm <> 'Ese recibo ya está firmado' then raise; end if;
  end;
  reset role;
  if (r.signed_at is not null and r.signed_name = nombre) is not true then raise exception '8. firmar_recibo devolvió %', row_to_json(r); end if;
  select * into r from public.week_payments where id = p1;
  if (r.propina_signed_at is not null and r.propina_signed_firma = fp and r.propina_signed_name = nombre
      and r.signed_at = t1 and r.signed_firma = fn) is not true then
    raise exception '8. propina: % / % / % / nómina % %', r.propina_signed_at, r.propina_signed_firma, r.propina_signed_name, r.signed_at, r.signed_firma;
  end if;
  resumen := resumen || 'propina firmada ok; ';

  -- 9
  begin
    update public.week_payments set propina = propina + 1 where id = p1;
    raise exception '9. cambió la propina firmada';
  exception when raise_exception then
    if sqlerrm <> 'Ese recibo ya está firmado' then raise; end if;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', dueno, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.week_payments set propina = propina + 1 where id = p1;
  get diagnostics n = row_count;
  reset role;
  if n <> 0 then raise exception '9. el dueño cambió la propina firmada: % filas', n; end if;
  resumen := resumen || 'propina firmada fija ok; ';

  -- 10
  insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina, sueldo_semanal, pago_fijo, bolsa, puntos_total, propina_paid_at)
  values (rid, w2, sid, 6, 7, 3000, 100, 3500, false, 1000, 70, now()) returning id into p2;
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform * from public.firmar_recibo(p2, null, fp, 'propina');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', dueno, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.week_payments where id = p2;
  get diagnostics n = row_count;
  reset role;
  if n <> 0 then raise exception '10. el dueño borró el pago con la propina firmada'; end if;
  begin
    delete from public.week_payments where id = p2;
    raise exception '10. borró el pago con la propina firmada';
  exception when raise_exception then
    if sqlerrm <> 'Ese recibo ya está firmado' then raise; end if;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform * from public.firmar_recibo(p2, null, fn, 'nomina');
  reset role;
  if (select signed_at from public.week_payments where id = p2) is null then raise exception '10. no firmó la nómina después de la propina'; end if;
  resumen := resumen || 'propina firmada no se borra y la nómina se firma después ok; ';

  -- 11
  set local role authenticated;
  perform public.registrar_revision_firma(p1, 'se_parece', 'Coincide', null, 'nomina');
  perform public.registrar_revision_firma(p1, 'no_se_parece', 'No coincide', null, 'propina');
  begin
    perform public.registrar_revision_firma(p1, 'se_parece', 'Coincide', null, 'propina');
    raise exception '11. dos revisiones de la misma propina';
  exception when raise_exception then
    if sqlerrm <> 'Esa firma ya tiene revisión' then raise; end if;
  end;
  reset role;
  select string_agg(tipo, ',' order by tipo) into t from public.firma_revisiones where week_payment_id = p1;
  if t is distinct from 'nomina,propina' then raise exception '11. revisiones: %', t; end if;
  resumen := resumen || 'una revisión por tipo ok; ';

  -- 12
  t := private.semana_texto(w1);
  select count(*) into n from public.notificaciones x
  where (x.user_id, x.tipo, x.clave, x.cuerpo) in (
    (emp, 'recibo_listo', 'recibo:' || p1, 'Tu recibo de nómina de ' || t || ' está listo para firmar.'),
    (emp, 'propina_lista', 'propina:' || p1, 'Tu recibo de propina de ' || t || ' está listo para firmar.'),
    (dueno, 'recibo_firmado', 'firma:' || p1, sname || ' firmó su recibo de nómina de ' || t || '.'),
    (dueno, 'recibo_firmado', 'firma_propina:' || p1, sname || ' firmó su recibo de propina de ' || t || '.'));
  if n <> 4 then
    raise exception '12. % de 4 avisos. Hay: %', n,
      (select string_agg(x.tipo || ' ' || x.clave || ' ' || x.cuerpo, ' | ') from public.notificaciones x
       where x.user_id in (emp, dueno) and x.clave like '%' || p1);
  end if;
  resumen := resumen || 'avisos ok; ';

  -- 13
  insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina, sueldo_semanal, pago_fijo, bolsa, puntos_total)
  values (rid, w3, sid, 6, 0, 3000, 0, 3500, false, 0, 0) returning id into p3;
  if (select propina_paid_at from public.week_payments where id = p3) is null then raise exception '13. la propina 0 no nació pagada'; end if;
  update public.week_payments set propina_paid_at = null where id = p3;
  update public.week_payments set propina_paid_at = now() where id = p3;
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.firmar_recibo(p3, null, fp, 'propina');
    raise exception '13. firmó una propina de 0';
  exception when raise_exception then
    if sqlerrm <> 'Esa semana no hubo propina' then raise; end if;
  end;
  begin
    perform public.ine_para_firmar(p3, 'propina');
    raise exception '13. ine_para_firmar con una propina de 0';
  exception when raise_exception then
    if sqlerrm <> 'Esa semana no hubo propina' then raise; end if;
  end;
  reset role;
  if exists (select 1 from public.notificaciones where clave = 'propina:' || p3) then raise exception '13. avisó una propina de 0'; end if;
  resumen := resumen || 'propina 0 ok; ';

  -- 14
  perform set_config('request.jwt.claims', json_build_object('sub', dueno, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina, propina_signed_at)
    values (rid, w4, sid, 6, 7, 3000, 100, now());
    raise exception '14. el dueño insertó un pago con la propina firmada';
  exception when insufficient_privilege then null;
  end;
  reset role;
  resumen := resumen || 'insert con propina firmada rechazado ok; ';

  -- 15
  select count(*) into n from (
    select p.proname from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('firmar_recibo', 'mis_recibos', 'ine_para_firmar', 'registrar_revision_firma')
    group by p.proname
    having count(*) = 1
       and not bool_or(has_function_privilege('anon', p.oid, 'execute'))
       and bool_and(has_function_privilege('authenticated', p.oid, 'execute'))
  ) x;
  if n <> 4 then raise exception '15. solo % de 4 funciones sin sobrecarga, sin anon y con authenticated', n; end if;
  resumen := resumen || 'permisos ok; ';

  -- 16
  perform set_config('request.jwt.claims', json_build_object('sub', emp, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform * from public.firmar_recibo(p3, null, fn, 'otro');
    raise exception '16. firmó un recibo de tipo otro';
  exception when raise_exception then
    if sqlerrm <> 'Recibo inválido' then raise; end if;
  end;
  reset role;
  resumen := resumen || 'tipo inválido ok; ';

  -- 17
  select weekly_salary, monthly_salary into sem0, mes0 from public.staff where id = sid;
  update public.staff set weekly_salary = 3500 where id = sid;
  select * into r from public.staff where id = sid;
  if r.monthly_salary <> 14000 then raise exception '17. semanal 3500 dejó el mensual en %', r.monthly_salary; end if;
  update public.staff set monthly_salary = 10000 where id = sid;
  select * into r from public.staff where id = sid;
  if r.weekly_salary <> 2500 then raise exception '17. mensual 10000 dejó el semanal en %', r.weekly_salary; end if;
  -- El trigger recalcula el mensual desde el semanal: no se compara con mes0.
  update public.staff set weekly_salary = sem0, monthly_salary = mes0 where id = sid;
  select * into r from public.staff where id = sid;
  if (r.weekly_salary = sem0 and r.monthly_salary = sem0 * 4) is not true then
    raise exception '17. al regresar quedó semanal % y mensual % (semanal original %)', r.weekly_salary, r.monthly_salary, sem0;
  end if;
  resumen := resumen || 'sueldo en sync ok';

  raise exception 'OK: %', resumen;
end;
$$;
