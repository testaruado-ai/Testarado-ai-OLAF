-- 0033 unidades: lista editable de unidades del restaurante para el pedido (spec 2026-11-20-unidades-editables-design; aprobada por Alex el 2026-11-20).
-- La ven los miembros; la editan el dueño y los jefes (como suppliers). Borrar o renombrar no toca products.unit.

create table public.units (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 30 and name = btrim(name)),
  created_at timestamptz not null default now()
);
-- Único sin importar mayúsculas: "kg" y "KG" son la misma. También sirve de índice por restaurante.
create unique index units_restaurant_name on public.units (restaurant_id, lower(name));

revoke all on public.units from anon, authenticated;
grant select, delete on public.units to authenticated;
grant insert (restaurant_id, name) on public.units to authenticated;
grant update (name) on public.units to authenticated;
alter table public.units enable row level security;

create policy units_select on public.units for select to authenticated using (private.is_member(restaurant_id));
create policy units_insert on public.units for insert to authenticated with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy units_update on public.units for update to authenticated
  using (private.has_role(restaurant_id, array['dueno', 'jefe'])) with check (private.has_role(restaurant_id, array['dueno', 'jefe']));
create policy units_delete on public.units for delete to authenticated using (private.has_role(restaurant_id, array['dueno', 'jefe']));

-- Lista inicial, ya sin duplicados, para los restaurantes que existen.
insert into public.units (restaurant_id, name)
select r.id, u.name
from public.restaurants r
cross join unnest(array['pz', 'kg', 'g', 'L', 'ml', 'bt', 'paq', 'caja', 'bolsa', 'domo', 'charola', 'lata', 'frasco', 'galón', 'ramo', 'bloque']) as u(name)
on conflict do nothing;
