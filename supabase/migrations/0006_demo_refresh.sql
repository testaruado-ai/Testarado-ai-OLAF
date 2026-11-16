-- 0006 demo_refresh: regenera los datos de ejemplo (venta, asistencias y packs) de la semana actual y la anterior,
-- relativas a hoy en la zona horaria del restaurante. Determinista: todo sale de hashtext sobre la fecha, sin random().
-- Solo la ejecuta service_role (nunca anon ni authenticated). Idempotente: upsert por clave natural.
create function public.demo_refresh(rid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  tz text;
  cerrados int[];
  hoy date;
  semana date;  -- lunes de la semana actual
  previa date;  -- lunes de la semana anterior
begin
  select coalesce(settings->>'timezone', 'America/Mexico_City'),
         array(select (jsonb_array_elements_text(coalesce(settings->'closed_weekdays', '[]'::jsonb)))::int)
    into tz, cerrados
    from public.restaurants where id = rid;
  if not found then
    raise exception 'restaurante % no existe', rid;
  end if;

  hoy := (now() at time zone tz)::date;
  semana := hoy - (extract(isodow from hoy)::int - 1);
  previa := semana - 7;

  -- Venta diaria: total semanal entre 121,000 y 153,000 repartido entre los días abiertos con pesos fijos (lun a dom).
  insert into public.sales_days (restaurant_id, day, cash, cash_tips, debit, credit)
  with base as (
    select ws, ws + g as day, 121000 + (abs(hashtext(ws::text)::bigint) % 32001) as total,
           (array[0, 10, 11, 14, 20, 25, 20])[extract(isodow from ws + g)::int] as peso
    from unnest(array[previa, semana]) ws cross join generate_series(0, 6) g
  ),
  abiertos as (
    select *, sum(peso) over (partition by ws) as suma
    from base where not (extract(isodow from day)::int = any (cerrados))
  ),
  reparto as (
    select ws, day, total, round(total::numeric * peso / suma, 2) as monto from abiertos
  ),
  ajustado as (
    select day,
           monto + case when day = max(day) over (partition by ws)
                        then total - sum(monto) over (partition by ws) else 0 end as monto
    from reparto
  ),
  partes as (
    select day, monto, abs(hashtext(day::text)::bigint) as h from ajustado where day <= hoy
  ),
  efectivo as (
    select day, monto, h, round(monto * (0.04 + (h % 400) / 10000.0), 2) as cash from partes
  )
  select rid, day, cash, round(cash * 0.10, 2),
         round((monto - cash) * (0.30 + ((h / 400) % 100) / 1000.0), 2),
         (monto - cash) - round((monto - cash) * (0.30 + ((h / 400) % 100) / 1000.0), 2)
  from efectivo
  on conflict (restaurant_id, day) do update
    set cash = excluded.cash, cash_tips = excluded.cash_tips, debit = excluded.debit, credit = excluded.credit;

  -- Asistencias del personal activo en los días abiertos hasta hoy: 1 (80 %), 0.5 (10 %) o 0 (10 %).
  -- El eventual (con pago fijo semanal) solo viene sábado y domingo.
  insert into public.attendance (restaurant_id, staff_id, day, points)
  select rid, s.id, d::date,
         case when abs(hashtext(s.id::text || d::date::text)::bigint) % 20 < 16 then 1
              when abs(hashtext(s.id::text || d::date::text)::bigint) % 20 < 18 then 0.5
              else 0 end
  from public.staff s
  cross join generate_series(previa::timestamp, hoy::timestamp, interval '1 day') d
  where s.restaurant_id = rid and s.active
    and not (extract(isodow from d)::int = any (cerrados))
    and (s.fixed_weekly is null or extract(isodow from d)::int in (6, 7))
  on conflict (staff_id, day) do update set points = excluded.points;

  -- Packs por servicio de hoy a 13 días después. El desayuno solo sábado y domingo.
  insert into public.packs (restaurant_id, day, service, people, reservations)
  select rid, d, sv.service, p.people, least(p.people, round(p.people * (0.4 + ((p.h / 7) % 40) / 100.0))::int)
  from generate_series(hoy::timestamp, (hoy + 13)::timestamp, interval '1 day') g
  cross join lateral (select g::date as d, extract(isodow from g)::int as dow) x
  cross join (values ('desayuno', 4, 12, 0), ('comida', 20, 41, 15), ('cena', 25, 41, 20)) as sv(service, minimo, rango, extra_finde)
  cross join lateral (
    select abs(hashtext(x.d::text || sv.service)::bigint) as h
  ) hh
  cross join lateral (
    select hh.h, sv.minimo + (hh.h % sv.rango) + case when x.dow >= 5 then sv.extra_finde else 0 end as people
  ) p
  where not (x.dow = any (cerrados))
    and (sv.service <> 'desayuno' or x.dow in (6, 7))
  on conflict (restaurant_id, day, service) do update
    set people = excluded.people, reservations = excluded.reservations;
end $$;

revoke all on function public.demo_refresh(uuid) from public, anon, authenticated;
grant execute on function public.demo_refresh(uuid) to service_role;
