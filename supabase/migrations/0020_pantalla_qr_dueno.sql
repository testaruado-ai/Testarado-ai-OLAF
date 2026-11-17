-- 0020 ajustes de la pantalla del QR (revision de seguridad, parte del cambio aprobado por Alex el 2026-11-16).
-- 1. Un permiso de pantalla deja de servir si quien lo creo ya no es dueño de ese restaurante (o se borro su cuenta).
-- 2. Cerrar un permiso lo hace "Salir" ya con la sesion del dueño: anon ya no lo necesita.
-- Tablet perdida o robada: update private.pantallas_qr set cerrada_at = now() where restaurant_id = '<id>' and cerrada_at is null;

create or replace function private.pantalla_qr(p_token text) returns uuid
language sql stable set search_path = '' as $$
  select p.restaurant_id from private.pantallas_qr p
  where coalesce(p_token, '') ~ '^[0-9a-f]{48}$'
    and p.token_hash = extensions.digest(p_token, 'sha256')
    and p.cerrada_at is null
    and exists (
      select 1 from public.memberships m
      where m.user_id = p.creada_por and m.restaurant_id = p.restaurant_id and m.role = 'dueno'
    );
$$;
revoke all on function private.pantalla_qr(text) from public, anon, authenticated;

revoke execute on function public.cerrar_pantalla_qr(text) from anon;
