-- Horarios: un turno por persona y día. ends_at nulo = "Cierre". Sin fila = descansa.
create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  day date not null,
  starts_at time not null,
  ends_at time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, staff_id, day),
  check (ends_at is null or ends_at > starts_at),
  foreign key (staff_id, restaurant_id) references public.staff(id, restaurant_id) on delete cascade
);
create index on public.shifts (restaurant_id, day);
create index on public.shifts (staff_id);

grant select, insert, update, delete on public.shifts to authenticated;
revoke all on public.shifts from anon;
alter table public.shifts enable row level security;

-- Lo ve cualquier miembro; solo el dueño lo cambia.
create policy shifts_select on public.shifts for select to authenticated using (private.is_member(restaurant_id));
create policy shifts_insert on public.shifts for insert to authenticated with check (private.has_role(restaurant_id, array['dueno']));
create policy shifts_update on public.shifts for update to authenticated
  using (private.has_role(restaurant_id, array['dueno'])) with check (private.has_role(restaurant_id, array['dueno']));
create policy shifts_delete on public.shifts for delete to authenticated using (private.has_role(restaurant_id, array['dueno']));

-- staff solo lo lee el dueño (tiene sueldos). Para el horario, cualquier miembro ve nombre y área, nada más.
create function public.staff_roster(rid uuid) returns table (id uuid, name text, area text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.name, s.area
  from public.staff s
  where s.restaurant_id = rid and s.active and private.is_member(rid)
  order by s.name;
$$;
revoke all on function public.staff_roster(uuid) from public, anon;
grant execute on function public.staff_roster(uuid) to authenticated;
