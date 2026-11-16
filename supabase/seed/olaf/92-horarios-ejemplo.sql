-- 92 horarios de ejemplo: la semana actual (lunes cerrado) con el patrón de Olaf Herramientas.
-- "07-15" = 07:00 a 15:00; "15-C" = 15:00 al cierre; "" = descansa. Idempotente: no pisa turnos que ya existan.
with r as (select id from public.restaurants where slug = 'olaf'),
semana as (select date_trunc('week', (now() at time zone 'America/Mexico_City')::date)::date as lunes),
patron(nombre, dias) as (values
  ('Paco',            array['', '07-15', '07-15', '07-15', '13-21', '15-C', '07-15']),
  ('Kelly',           array['', '15-C', '15-C', '15-C', '07-15', '15-C', '11-C']),
  ('Edras',           array['', '15-C', '', '15-C', '15-C', '13-21', '11-C']),
  ('Gabriel',         array['', '10-18', '10-18', '10-18', '15-C', '07-15', '10-18']),
  ('Gael',            array['', '', '15-C', '15-C', '15-C', '09-17', '11-C']),
  ('Ángela',          array['', '14-22', '14-22', '14-22', '14-22', '14-22', '11-C']),
  ('Jenny',           array['', '15-C', '15-C', '15-C', '14-22', '11-19', '11-C']),
  ('Erick',           array['', '', '', '', '15-C', '15-C', '15-C']),
  ('Diana',           array['', '07-15', '07-15', '07-15', '07-15', '07-C', '08-16']),
  ('Alma',            array['', '15-C', '15-C', '15-C', '15-C', '15-C', '11-C']),
  ('María Guadalupe', array['', '07-15', '07-15', '07-15', '07-15', '14-C', '07-15']),
  ('Cristian',        array['', '15-C', '15-C', '15-C', '14-C', '14-C', '13-C'])
),
turnos as (
  select p.nombre, (s.lunes + (d.i - 1)::int) as dia, split_part(d.v, '-', 1) as ini, split_part(d.v, '-', 2) as fin
  from patron p, semana s, unnest(p.dias) with ordinality as d(v, i)
  where d.v <> ''
)
insert into public.shifts (restaurant_id, staff_id, day, starts_at, ends_at)
select r.id, st.id, t.dia, (t.ini || ':00')::time, case when t.fin = 'C' then null else (t.fin || ':00')::time end
from turnos t
join r on true
join public.staff st on st.restaurant_id = r.id and st.name = t.nombre
on conflict (restaurant_id, staff_id, day) do nothing;
