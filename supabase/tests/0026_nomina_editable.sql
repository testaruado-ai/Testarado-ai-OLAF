-- Prueba de 0026 nómina editable. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, después de aplicar 0026. Usa un staff de 'olaf'.
-- Sin assert: "if (...) is not true" también falla con null.
do $$
declare
  rid uuid;
  sid uuid;
  d date := '2027-03-08';  -- lunes
  v numeric;
begin
  select x.id into rid from public.restaurants x where x.slug = 'olaf';
  select s.id into sid from public.staff s where s.restaurant_id = rid limit 1;
  if (rid is not null and sid is not null) is not true then raise exception 'faltan datos demo'; end if;

  -- attendance_adjust: acepta 1.17 y tip_delta -1; rechaza delta 7.5 y tip_delta 15.
  insert into public.attendance_adjust (restaurant_id, week, staff_id, delta, tip_delta) values (rid, d, sid, 1.17, -1);
  select delta into v from public.attendance_adjust where restaurant_id = rid and week = d and staff_id = sid;
  if (v = 1.17) is not true then raise exception 'delta 1.17 guardado como %', v; end if;
  begin
    update public.attendance_adjust set delta = 7.5 where restaurant_id = rid and week = d and staff_id = sid;
    raise exception 'acepto delta 7.5';
  exception when check_violation then null;
  end;

  begin
    update public.attendance_adjust set tip_delta = 15 where restaurant_id = rid and week = d and staff_id = sid;
    raise exception 'acepto tip_delta 15';
  exception when check_violation then null;
  end;

  -- staff.tip_offset: 2 entra, 8 no.
  update public.staff set tip_offset = 2 where id = sid;
  begin
    update public.staff set tip_offset = 8 where id = sid;
    raise exception 'acepto tip_offset 8';
  exception when check_violation then null;
  end;

  -- tip_deductions: rechaza monto 0 y nota vacía.
  begin
    insert into public.tip_deductions (restaurant_id, week, amount, note) values (rid, d, 0, 'x');
    raise exception 'acepto amount 0';
  exception when check_violation then null;
  end;
  begin
    insert into public.tip_deductions (restaurant_id, week, amount, note) values (rid, d, 10, '');
    raise exception 'acepto note vacia';
  exception when check_violation then null;
  end;

  -- week_payments guarda 5.83 sin redondear a 5.8.
  insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina)
  values (rid, d, sid, 5.83, 1, 0, 0);
  select dias into v from public.week_payments where restaurant_id = rid and week = d and staff_id = sid;
  if (v = 5.83) is not true then raise exception 'dias guardado como %', v; end if;

  if ((select settings->>'tip_pct' from public.restaurants where id = rid) = '0.12') is not true then
    raise exception 'tip_pct de Olaf no es 0.12';
  end if;

  raise exception 'OK: 0026';
end $$;
