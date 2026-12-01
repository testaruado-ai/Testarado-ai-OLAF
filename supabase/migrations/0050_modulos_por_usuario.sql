-- 0050 Secciones por usuario (pedido de Alex, 1 dic): Andrés elige qué secciones ve cada jefe o personal.
-- memberships.modulos: null = todo lo de su rol y áreas (como antes); una lista solo QUITA (lib/modulos.ts hace la intersección).
-- Los permisos de datos siguen por rol en RLS: esto solo esconde secciones en la app.
-- La escribe solo guardar_modulos: memberships no tiene política de escritura para authenticated.

alter table public.memberships add column modulos text[];

create function public.guardar_modulos(p_restaurant uuid, p_user uuid, p_modulos text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not private.has_role(p_restaurant, array['dueno']) then
    raise exception 'Solo el dueño elige las secciones';
  end if;
  if cardinality(p_modulos) > 50 then
    raise exception 'Revisa las secciones';
  end if;
  update public.memberships m set modulos = p_modulos
  where m.restaurant_id = p_restaurant and m.user_id = p_user and m.role <> 'dueno';
  if not found then
    raise exception 'A ese usuario no se le pueden elegir secciones';
  end if;
end;
$$;

revoke all on function public.guardar_modulos(uuid, uuid, text[]) from public, anon;
grant execute on function public.guardar_modulos(uuid, uuid, text[]) to authenticated;
