-- 0012 pagos de la semana: "Pagado" se guarda con los montos y lo que los produjo (dias y puntos). Solo el dueño.
create table public.week_payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  week date not null,              -- lunes de la semana
  staff_id uuid not null,
  dias numeric(3,1) not null,      -- dias trabajados que produjeron la nomina
  puntos numeric(3,1) not null,    -- puntos de propina de esa persona
  nomina numeric(12,2) not null,
  propina numeric(12,2) not null,
  paid_at timestamptz not null default now(),
  unique (restaurant_id, week, staff_id),
  foreign key (staff_id, restaurant_id) references public.staff(id, restaurant_id) on delete cascade
);
create index on public.week_payments (staff_id);

-- Mismo endurecimiento que las demás tablas (0002, 0011): se quita todo y se da solo lo necesario.
revoke all on public.week_payments from anon, authenticated;
grant select, insert, delete on public.week_payments to authenticated;

alter table public.week_payments enable row level security;

create policy week_payments_select on public.week_payments for select to authenticated using (private.has_role(restaurant_id, array['dueno']));
create policy week_payments_insert on public.week_payments for insert to authenticated with check (private.has_role(restaurant_id, array['dueno']));
create policy week_payments_delete on public.week_payments for delete to authenticated using (private.has_role(restaurant_id, array['dueno']));
