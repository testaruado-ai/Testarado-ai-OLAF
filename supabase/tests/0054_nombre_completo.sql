-- Prueba de 0054. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- 1. Sin apellidos, el nombre completo es el nombre corto.
-- 2. Con apellidos: mis_recibos y firmar_recibo usan "Nombre Paterno Materno"; staff.name no cambia.
-- 3. Un apellido de más de 40 letras no entra.
do $$
declare
  rid uuid; edras uuid; edras_staff uuid; rec uuid; firma text; r record; v text;
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select s.id, s.user_id into edras_staff, edras from public.staff s where s.restaurant_id = rid and s.name = 'Edraz' and s.active;
  if (rid is not null and edras is not null) is not true then raise exception 'faltan datos demo'; end if;

  update public.staff set apellido_paterno = null, apellido_materno = null where id = edras_staff;
  select private.nombre_completo(s) into v from public.staff s where s.id = edras_staff;
  if v is distinct from 'Edraz' then raise exception 'sin apellidos: %', v; end if;

  update public.staff set apellido_paterno = ' Pérez ', apellido_materno = '' where id = edras_staff;
  select private.nombre_completo(s) into v from public.staff s where s.id = edras_staff;
  if v is distinct from 'Edraz Pérez' then raise exception 'materno vacío: %', v; end if;

  update public.staff set apellido_paterno = 'Pérez', apellido_materno = 'López' where id = edras_staff;
  begin
    update public.staff set apellido_materno = repeat('a', 41) where id = edras_staff;
    raise exception 'entró un apellido de 41';
  exception when check_violation then null;
  end;

  delete from public.week_payments where restaurant_id = rid and staff_id = edras_staff and week = date '2026-01-05';
  insert into public.week_payments (restaurant_id, staff_id, week, dias, puntos, nomina, propina, sueldo_mensual, pago_fijo, propina_paid_at)
  values (rid, edras_staff, date '2026-01-05', 6, 6, 3000, 500, 14000, false, now())
  returning id into rec;
  firma := rid || '/' || edras || '/' || gen_random_uuid() || '.png';
  insert into storage.objects (bucket_id, name, owner_id) values ('firmas', firma, edras::text);

  perform set_config('request.jwt.claims', json_build_object('sub', edras, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select m.staff_name into v from public.mis_recibos() m where m.id = rec;
  if v is distinct from 'Edraz Pérez López' then raise exception 'mis_recibos: %', v; end if;
  select * into r from public.firmar_recibo(rec, '', firma);
  if r.signed_name is distinct from 'Edraz Pérez López' then raise exception 'signed_name: %', r.signed_name; end if;
  reset role;

  if (select name from public.staff where id = edras_staff) <> 'Edraz' then raise exception 'cambió staff.name'; end if;
  raise exception 'OK: el recibo lleva el nombre completo y la app sigue con el corto';
end;
$$;
