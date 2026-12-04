-- Prueba de 0059. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Usa enero de 2020 (sin datos reales) y entra como personas reales sin cambiarles nada.
-- 1. Un jefe guarda el pack con su lista; alguien del personal la ve y no la puede cambiar.
-- 2. Lo que no es una lista, o una de más de 300, no entra.
-- 3. Corregir los números a mano no borra la lista.
-- 4. Al guardar una lista se borran las de más de 7 días; las recientes y los totales se quedan.
-- 5. Como guarda la app (insert … on conflict do update): sin lista (corrección a mano) no borra nada; con lista sí.
do $$
declare
  rid uuid; jefe uuid; personal uuid; n int; l jsonb;
  v_lista jsonb := '[{"hora":"14:00","nombre":"Prueba 0059","personas":4},{"hora":"15:30","nombre":"Prueba dos","personas":2}]';
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select user_id into jefe from public.memberships where restaurant_id = rid and role = 'jefe' and 'sala' = any (areas) limit 1;
  select user_id into personal from public.memberships where restaurant_id = rid and role = 'personal' limit 1;
  if (rid is not null and jefe is not null and personal is not null) is not true then raise exception 'faltan datos: restaurante, un jefe de sala o alguien del personal'; end if;
  if exists (select 1 from public.packs where restaurant_id = rid and day between date '2020-01-01' and date '2020-01-31') then
    raise exception 'ya hay packs en enero de 2020: elige otras fechas';
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', jefe, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.packs (restaurant_id, day, service, people, reservations, lista) values (rid, date '2020-01-10', 'comida', 6, 2, v_lista);
  insert into public.packs (restaurant_id, day, service, people, reservations, lista) values (rid, date '2020-01-15', 'comida', 6, 2, v_lista);
  begin
    insert into public.packs (restaurant_id, day, service, lista) values (rid, date '2020-01-06', 'cena', '{"hora":"20:00"}');
    raise exception '2. entró algo que no es una lista';
  exception when check_violation then null;
  end;
  begin
    insert into public.packs (restaurant_id, day, service, lista)
      select rid, date '2020-01-06', 'cena', jsonb_agg(jsonb_build_object('hora', '20:00', 'nombre', 'x', 'personas', 2)) from generate_series(1, 301);
    raise exception '2. entró una lista de 301';
  exception when check_violation then null;
  end;
  update public.packs set people = 7 where restaurant_id = rid and day = date '2020-01-15' and service = 'comida';
  select p.lista into l from public.packs p where restaurant_id = rid and day = date '2020-01-15' and service = 'comida';
  if l is distinct from v_lista then raise exception '3. corregir las personas a mano cambió la lista'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', personal, 'role', 'authenticated')::text, true);
  select count(*) into n from public.packs where restaurant_id = rid and day = date '2020-01-15' and jsonb_array_length(packs.lista) = 2;
  if n <> 1 then raise exception '1. el personal no ve la lista'; end if;
  update public.packs set lista = null where restaurant_id = rid and day = date '2020-01-15';
  get diagnostics n = row_count;
  if n <> 0 then raise exception '1. el personal cambió la lista'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', jefe, 'role', 'authenticated')::text, true);
  insert into public.packs (restaurant_id, day, service, people, reservations, lista) values (rid, date '2020-01-20', 'cena', 4, 1, v_lista);
  select count(*) into n from public.packs where restaurant_id = rid and day = date '2020-01-10' and packs.lista is null and people = 6 and reservations = 2;
  if n <> 1 then raise exception '4. la lista de hace 10 días no se borró, o se perdieron sus totales'; end if;
  select count(*) into n from public.packs where restaurant_id = rid and day in (date '2020-01-15', date '2020-01-20') and packs.lista is not null;
  if n <> 2 then raise exception '4. se borró una lista reciente'; end if;

  insert into public.packs (restaurant_id, day, service, people, reservations) values (rid, date '2020-01-30', 'cena', 5, 1)
    on conflict (restaurant_id, day, service) do update set people = excluded.people, reservations = excluded.reservations;
  select count(*) into n from public.packs where restaurant_id = rid and day in (date '2020-01-15', date '2020-01-20') and packs.lista is not null;
  if n <> 2 then raise exception '5. una corrección a mano (sin lista) borró listas'; end if;
  insert into public.packs (restaurant_id, day, service, people, reservations, lista) values (rid, date '2020-01-30', 'cena', 4, 2, v_lista)
    on conflict (restaurant_id, day, service) do update set people = excluded.people, reservations = excluded.reservations, lista = excluded.lista;
  select count(*) into n from public.packs where restaurant_id = rid and day between date '2020-01-01' and date '2020-01-31' and packs.lista is not null;
  if n <> 1 then raise exception '5. guardar la captura sobre un pack que ya existía no borró las listas viejas (quedan %)', n; end if;
  select count(*) into n from public.packs where restaurant_id = rid and day = date '2020-01-30' and people = 4 and jsonb_array_length(packs.lista) = 2;
  if n <> 1 then raise exception '5. la captura no reemplazó el pack que ya existía'; end if;

  raise exception 'OK: 0059 lista de reservaciones';
end;
$$;
