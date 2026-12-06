-- Prueba de 0061. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Inserta en auth.users como lo hace Supabase Auth (fila mínima) y no deja nada guardado.
-- 1. Una cuenta con el dominio interno entra, también con mayúsculas.
-- 2. Un correo de fuera, uno con truco y una cuenta sin correo se rechazan con "Registro cerrado".
-- 3. Supabase Auth (supabase_auth_admin) puede usar la función; anon y authenticated no.
do $$
declare
  resumen text := ''; antes bigint; n bigint;
  fila text := $q$insert into auth.users (instance_id, id, aud, role, email, encrypted_password, created_at, updated_at)
    values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', %L, 'x', now(), now())$q$;
  malo text;
begin
  select count(*) into antes from auth.users;

  execute format(fila, 'prueba-0061@equipo.invalid');
  execute format(fila, 'Prueba-0061b@EQUIPO.invalid');
  select count(*) into n from auth.users;
  if n <> antes + 2 then raise exception 'la cuenta interna no entró'; end if;
  resumen := resumen || 'interna entra; ';

  foreach malo in array array['prueba-0061@example.com', 'malo@example.com@equipo.invalid', 'prueba@equipo.invalid.example.com'] loop
    begin
      execute format(fila, malo);
      raise exception 'entró %', malo;
    exception when others then
      if sqlerrm <> 'Registro cerrado' then raise; end if;
    end;
  end loop;
  begin
    execute format(fila, null);
    raise exception 'entró una cuenta sin correo';
  exception when others then
    if sqlerrm <> 'Registro cerrado' then raise; end if;
  end;
  resumen := resumen || 'de fuera, con truco y sin correo no entran; ';

  if not has_function_privilege('supabase_auth_admin', 'private.solo_cuentas_internas()', 'execute')
     or not has_schema_privilege('supabase_auth_admin', 'private', 'usage') then
    raise exception 'Supabase Auth no puede usar la función';
  end if;
  if has_function_privilege('anon', 'private.solo_cuentas_internas()', 'execute')
     or has_function_privilege('authenticated', 'private.solo_cuentas_internas()', 'execute') then
    raise exception 'la función quedó abierta';
  end if;
  resumen := resumen || 'permisos bien; ';

  raise exception 'OK: %', resumen;
end $$;
