-- 0014 ajuste de asistencias (aprobada por Alex el 2026-11-16).
-- 1. El ± manual por persona y semana, como el contador de Olaf Herramientas: altas y bajas a media semana. Solo el dueño.
-- 2. mis_recibos devuelve los turnos y el ajuste de esa semana: el recibo del empleado muestra faltas y descansos reales.

create table public.attendance_adjust (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  week date not null check (extract(isodow from week) = 1), -- lunes de la semana
  staff_id uuid not null,
  delta numeric(3,1) not null check (delta between -7 and 7 and delta * 2 = trunc(delta * 2)), -- de 0.5 en 0.5
  updated_at timestamptz not null default now(),
  unique (restaurant_id, week, staff_id),
  foreign key (staff_id, restaurant_id) references public.staff(id, restaurant_id) on delete cascade
);
create index on public.attendance_adjust (staff_id, restaurant_id);

-- Mismo endurecimiento que las demás tablas (0002, 0011, 0012).
revoke all on public.attendance_adjust from anon, authenticated;
grant select, insert, update, delete on public.attendance_adjust to authenticated;

alter table public.attendance_adjust enable row level security;

create policy attendance_adjust_select on public.attendance_adjust for select to authenticated using (private.has_role(restaurant_id, array['dueno']));
create policy attendance_adjust_insert on public.attendance_adjust for insert to authenticated with check (private.has_role(restaurant_id, array['dueno']));
create policy attendance_adjust_update on public.attendance_adjust for update to authenticated
  using (private.has_role(restaurant_id, array['dueno'])) with check (private.has_role(restaurant_id, array['dueno']));
create policy attendance_adjust_delete on public.attendance_adjust for delete to authenticated using (private.has_role(restaurant_id, array['dueno']));

-- Cambia lo que devuelve: hay que borrarla y crearla otra vez.
drop function public.mis_recibos();
create function public.mis_recibos() returns table (
  id uuid, week date, dias numeric, puntos numeric, nomina numeric, propina numeric,
  sueldo_mensual numeric, pago_fijo boolean, bolsa numeric, puntos_total numeric,
  signed_at timestamptz, signed_name text, staff_name text, staff_area text, asistencia jsonb,
  turnos jsonb, ajuste numeric)
language sql stable security definer set search_path = '' as $$
  select p.id, p.week, p.dias, p.puntos, p.nomina, p.propina,
    p.sueldo_mensual, p.pago_fijo, p.bolsa, p.puntos_total,
    p.signed_at, p.signed_name, s.name, s.area,
    coalesce((
      select jsonb_agg(jsonb_build_object('day', a.day, 'points', a.points) order by a.day)
      from public.attendance a
      where a.staff_id = p.staff_id and a.restaurant_id = p.restaurant_id
        and a.day between p.week and p.week + 6 and a.points > 0
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(distinct t.day)
      from public.shifts t
      where t.staff_id = p.staff_id and t.restaurant_id = p.restaurant_id
        and t.day between p.week and p.week + 6
    ), '[]'::jsonb),
    coalesce((
      select j.delta from public.attendance_adjust j
      where j.staff_id = p.staff_id and j.restaurant_id = p.restaurant_id and j.week = p.week
    ), 0)
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where s.user_id = (select auth.uid())
  order by p.week desc;
$$;
revoke all on function public.mis_recibos() from public, anon;
grant execute on function public.mis_recibos() to authenticated;
