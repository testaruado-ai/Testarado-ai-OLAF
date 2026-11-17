-- 0019 pantalla del QR sin sesion del dueño (aprobada por Alex el 2026-11-16).
-- "Mostrar QR de asistencia" crea un permiso de pantalla: solo sirve para pedir el codigo del minuto.
-- El aparato de la entrada guarda ese permiso (galleta httpOnly) y NO la sesion del dueño.
-- Solo se guarda el hash del permiso; el permiso en claro se entrega una vez.

create table private.pantallas_qr (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  token_hash bytea not null unique,
  creada_por uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  cerrada_at timestamptz
);
revoke all on private.pantallas_qr from public, anon, authenticated;
alter table private.pantallas_qr enable row level security;

-- Restaurante de un permiso abierto, o null. Revisa la forma antes de tocar la tabla.
create function private.pantalla_qr(p_token text) returns uuid
language sql stable set search_path = '' as $$
  select p.restaurant_id from private.pantallas_qr p
  where coalesce(p_token, '') ~ '^[0-9a-f]{48}$'
    and p.token_hash = extensions.digest(p_token, 'sha256')
    and p.cerrada_at is null;
$$;
revoke all on function private.pantalla_qr(text) from public, anon, authenticated;

-- Solo el dueño: crea el permiso y lo regresa (una sola vez).
create function public.crear_pantalla_qr(p_restaurant uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if not private.has_role(p_restaurant, array['dueno']) then
    raise exception 'Solo el dueño muestra el código';
  end if;
  insert into private.pantallas_qr (restaurant_id, token_hash, creada_por)
  values (p_restaurant, extensions.digest(v_token, 'sha256'), (select auth.uid()));
  return v_token;
end;
$$;
revoke all on function public.crear_pantalla_qr(uuid) from public, anon;
grant execute on function public.crear_pantalla_qr(uuid) to authenticated;

-- La pantalla (sin sesion) pide el codigo del minuto con su permiso. Permiso cerrado o falso: error.
create function public.qr_de_pantalla(p_token text) returns table (codigo text, vence timestamptz, zona text)
language plpgsql security definer set search_path = '' as $$
declare
  v_rid uuid := private.pantalla_qr(p_token);
  v_min bigint := floor(extract(epoch from now()) / 60)::bigint;
begin
  if v_rid is null then
    raise exception 'Pantalla no válida';
  end if;
  return query
    select private.qr_codigo(v_rid, v_min), to_timestamp((v_min + 1) * 60),
           coalesce(r.settings->>'timezone', 'America/Mexico_City')
    from public.restaurants r where r.id = v_rid;
end;
$$;
revoke all on function public.qr_de_pantalla(text) from public;
grant execute on function public.qr_de_pantalla(text) to anon, authenticated;

-- "Salir" de la pantalla: cierra su permiso (despues de revisar la contraseña del dueño en la app).
create function public.cerrar_pantalla_qr(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update private.pantallas_qr p set cerrada_at = now()
  where p.restaurant_id = private.pantalla_qr(p_token)
    and p.token_hash = extensions.digest(p_token, 'sha256');
end;
$$;
revoke all on function public.cerrar_pantalla_qr(text) from public;
grant execute on function public.cerrar_pantalla_qr(text) to anon, authenticated;

-- Solo Andrés muestra el QR: los jefes ya no piden el codigo.
create or replace function public.qr_asistencia(p_restaurant uuid) returns table (codigo text, vence timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_min bigint := floor(extract(epoch from now()) / 60)::bigint;
begin
  if not private.has_role(p_restaurant, array['dueno']) then
    raise exception 'Solo el dueño muestra el código';
  end if;
  return query select private.qr_codigo(p_restaurant, v_min), to_timestamp((v_min + 1) * 60);
end;
$$;
revoke all on function public.qr_asistencia(uuid) from public, anon;
grant execute on function public.qr_asistencia(uuid) to authenticated;
