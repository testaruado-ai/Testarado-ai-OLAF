-- Prueba de 0033 unidades. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, después de aplicar 0033. Usuarios de 'olaf' por memberships.username:
-- andres (dueño), paco (jefe de cocina), alma (personal).
do $$
declare
  rid uuid;
  andres uuid;
  paco uuid;
  alma uuid;
  n int;
  u uuid;
  resumen text := '';
begin
  select x.id into rid from public.restaurants x where x.slug = 'olaf';
  select m.user_id into andres from public.memberships m where m.restaurant_id = rid and m.username = 'andres';
  select m.user_id into paco from public.memberships m where m.restaurant_id = rid and m.username = 'paco';
  select m.user_id into alma from public.memberships m where m.restaurant_id = rid and m.username = 'alma';
  if (rid is not null and andres is not null and paco is not null and alma is not null) is not true then
    raise exception 'faltan datos demo';
  end if;

  -- 1. Siembra: las 16 unidades iniciales.
  select count(*) into n from public.units where restaurant_id = rid
    and name = any (array['pz', 'kg', 'g', 'L', 'ml', 'bt', 'paq', 'caja', 'bolsa', 'domo', 'charola', 'lata', 'frasco', 'galón', 'ramo', 'bloque']);
  if n <> 16 then raise exception 'siembra: % de 16', n; end if;
  resumen := resumen || 'siembra; ';

  -- 2. El dueño y un jefe agregan, cambian el nombre y borran.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.units (restaurant_id, name) values (rid, 'costal') returning id into u;
  update public.units set name = 'costales' where id = u;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'dueño no renombró'; end if;
  delete from public.units where id = u;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'dueño no borró'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', paco, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.units (restaurant_id, name) values (rid, 'rollo') returning id into u;
  resumen := resumen || 'dueño y jefe escriben; ';

  -- 3. Repetida sin importar mayúsculas, vacía o con espacios en las orillas: no.
  begin
    insert into public.units (restaurant_id, name) values (rid, 'KG');
    raise exception 'aceptó KG repetida';
  exception when others then
    if sqlerrm not like '%units_restaurant_name%' then raise; end if;
  end;
  begin
    insert into public.units (restaurant_id, name) values (rid, '');
    raise exception 'aceptó vacía';
  exception when others then
    if sqlerrm not like '%units_name_check%' then raise; end if;
  end;
  begin
    insert into public.units (restaurant_id, name) values (rid, ' kg');
    raise exception 'aceptó espacios';
  exception when others then
    if sqlerrm not like '%units_name_check%' then raise; end if;
  end;
  begin
    update public.units set name = 'Pz' where id = u;
    raise exception 'renombró a una repetida';
  exception when others then
    if sqlerrm not like '%units_restaurant_name%' then raise; end if;
  end;
  -- Otro restaurante: RLS (o la llave foránea) lo frena.
  begin
    insert into public.units (restaurant_id, name) values (gen_random_uuid(), 'ajena');
    raise exception 'jefe escribió en otro restaurante';
  exception when others then
    if sqlerrm not like '%row-level security%' and sqlerrm not like '%foreign key%' then raise; end if;
  end;
  reset role;
  resumen := resumen || 'repetidas y vacías no; ';

  -- 4. El personal lee, pero no escribe.
  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.units where restaurant_id = rid;
  if n < 17 then raise exception 'personal ve % unidades', n; end if;
  begin
    insert into public.units (restaurant_id, name) values (rid, 'tarro');
    raise exception 'personal insertó';
  exception when others then
    if sqlerrm not like '%row-level security%' then raise; end if;
  end;
  update public.units set name = 'rollos' where id = u;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'personal renombró'; end if;
  delete from public.units where id = u;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'personal borró'; end if;
  reset role;
  resumen := resumen || 'personal solo lee; ';

  raise exception 'OK: %', resumen;
end $$;
