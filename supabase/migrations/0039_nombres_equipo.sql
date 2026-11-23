-- 0039 nombres del equipo: los jefes solo leen su propia fila de memberships (RLS de 0002), así que en
-- Actividad e Inicio veían "Alguien" en lugar del nombre de los demás. Esta función da solo user_id y nombre
-- a cualquier miembro del restaurante (como staff_roster da los nombres del personal). No expone rol, áreas ni usuario.
create function public.nombres_equipo(rid uuid) returns table (user_id uuid, nombre text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, coalesce(nullif(btrim(m.display_name), ''), m.username, '')
  from public.memberships m
  where m.restaurant_id = rid and private.is_member(rid);
$$;
revoke all on function public.nombres_equipo(uuid) from public, anon;
grant execute on function public.nombres_equipo(uuid) to authenticated;
