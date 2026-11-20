-- 0026 nómina y propina editables (aprobada por Alex el 2026-11-19).
-- 1. Asistencias con decimales: attendance_adjust.delta pasa a numeric(4,2) (−7 a 7, sin regla de medios) y week_payments guarda 2 decimales.
-- 2. attendance_adjust.tip_delta: ajuste de puntos de propina por persona y semana (−14 a 14).
-- 3. staff.tip_offset: puntos fijos de propina por persona (se suman o restan).
-- 4. tip_deductions: descuentos generales a la bolsa de propina de la semana. Solo el dueño.
-- 5. Olaf: tip_pct 0.12 y falta_descanso activo.

alter table public.attendance_adjust drop constraint if exists attendance_adjust_delta_check;
alter table public.attendance_adjust alter column delta type numeric(4,2);
alter table public.attendance_adjust add constraint attendance_adjust_delta_check check (delta between -7 and 7);
alter table public.attendance_adjust add column tip_delta numeric(4,2) not null default 0 check (tip_delta between -14 and 14);

alter table public.staff add column tip_offset numeric(4,2) not null default 0 check (tip_offset between -7 and 7);

-- 5.83 se guardaba como 5.8 y la fila salía "cambiada" para siempre.
alter table public.week_payments
  alter column dias type numeric(5,2),
  alter column puntos type numeric(5,2),
  alter column puntos_total type numeric(7,2);

create table public.tip_deductions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  week date not null check (extract(isodow from week) = 1), -- lunes de la semana
  amount numeric(12,2) not null check (amount > 0),
  note text not null check (char_length(note) between 1 and 80),
  created_at timestamptz not null default now()
);
create index on public.tip_deductions (restaurant_id, week);

-- Mismo endurecimiento que las demás tablas (0002, 0011, 0012).
revoke all on public.tip_deductions from anon, authenticated;
grant select, insert, update, delete on public.tip_deductions to authenticated;

alter table public.tip_deductions enable row level security;

create policy tip_deductions_select on public.tip_deductions for select to authenticated using (private.has_role(restaurant_id, array['dueno']));
create policy tip_deductions_insert on public.tip_deductions for insert to authenticated with check (private.has_role(restaurant_id, array['dueno']));
create policy tip_deductions_update on public.tip_deductions for update to authenticated
  using (private.has_role(restaurant_id, array['dueno'])) with check (private.has_role(restaurant_id, array['dueno']));
create policy tip_deductions_delete on public.tip_deductions for delete to authenticated using (private.has_role(restaurant_id, array['dueno']));

update public.restaurants set settings = settings || '{"tip_pct":0.12,"falta_descanso":true}'::jsonb where slug = 'olaf';
