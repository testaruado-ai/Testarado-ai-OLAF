-- 0061 registro cerrado (aprobada por Alex el 2026-12-05, tras un ensayo en una transacción deshecha).
-- La revisión de seguridad del 5 dic encontró abierto el registro público de Supabase Auth. Ese día se apagó en el panel
-- ("Allow new users to sign up"). Esto es el segundo candado, por si alguien lo vuelve a prender:
-- la base solo deja nacer cuentas con el dominio interno, que es el que usa la función `usuarios` (LOGIN_DOMAIN).
-- Una cuenta de ese dominio creada desde fuera no puede confirmarse (no hay buzón), así que nunca llega a tener sesión.
-- Para dar de alta una cuenta con otro correo (como la de Soporte) hay que agregar su dominio aquí.

create function private.solo_cuentas_internas() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.email is null or lower(new.email) !~ '^[^@[:space:]]+@equipo\.invalid$' then
    raise exception 'Registro cerrado';
  end if;
  return new;
end;
$$;
revoke all on function private.solo_cuentas_internas() from public, anon, authenticated;
-- Supabase Auth inserta como supabase_auth_admin.
grant usage on schema private to supabase_auth_admin;
grant execute on function private.solo_cuentas_internas() to supabase_auth_admin;

create trigger solo_cuentas_internas before insert on auth.users
  for each row execute function private.solo_cuentas_internas();
