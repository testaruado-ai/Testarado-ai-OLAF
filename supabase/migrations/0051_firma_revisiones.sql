-- 0051: revisión con IA de la firma dibujada del recibo contra la firma de la INE (plan 2026-12-01).
-- Es una guía para el dueño, no bloquea la firma. La escribe /api/firmas/revisar con la sesión del dueño.
-- modelo null = no se comparó (faltaba la INE o falló la IA): la ruta la vuelve a intentar.
-- staff_id va aparte para el nombre (staff(name)) y el filtro por persona del asistente.

create table public.firma_revisiones (
  id uuid primary key default gen_random_uuid(),
  week_payment_id uuid not null unique references public.week_payments(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  resultado text not null check (resultado in ('se_parece', 'no_se_parece', 'no_se_ve')),
  nota text not null check (char_length(nota) between 1 and 200),
  modelo text,
  revisado_at timestamptz not null default now(),
  foreign key (staff_id, restaurant_id) references public.staff(id, restaurant_id) on delete cascade
);
create index firma_revisiones_restaurant on public.firma_revisiones (restaurant_id);

revoke all on public.firma_revisiones from anon, authenticated;
grant select, insert, update on public.firma_revisiones to authenticated;
alter table public.firma_revisiones enable row level security;

-- El recibo tiene que ser de ese restaurante y de esa persona (el exists corre con la RLS de week_payments).
create policy firma_revisiones_select on public.firma_revisiones for select to authenticated
  using (private.has_role(restaurant_id, array['dueno']));
create policy firma_revisiones_insert on public.firma_revisiones for insert to authenticated
  with check (private.has_role(restaurant_id, array['dueno'])
    and exists (select 1 from public.week_payments p
                where p.id = firma_revisiones.week_payment_id and p.restaurant_id = firma_revisiones.restaurant_id
                  and p.staff_id = firma_revisiones.staff_id));
create policy firma_revisiones_update on public.firma_revisiones for update to authenticated
  using (private.has_role(restaurant_id, array['dueno']))
  with check (private.has_role(restaurant_id, array['dueno'])
    and exists (select 1 from public.week_payments p
                where p.id = firma_revisiones.week_payment_id and p.restaurant_id = firma_revisiones.restaurant_id
                  and p.staff_id = firma_revisiones.staff_id));
