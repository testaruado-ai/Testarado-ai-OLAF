-- 07 personal: equipo vigente (Semana 121, sección 5.6) con sueldos de referencia mensuales.
-- Erick es eventual: se paga por fin de semana (fixed_weekly) y no recibe propina.
insert into public.staff (restaurant_id, name, area, monthly_salary, fixed_weekly, gets_tips)
select r.id, v.name, v.area, v.salary, v.fixed_weekly, v.gets_tips
from (select id from public.restaurants where slug = 'olaf') r
cross join (values
  ('Paco', 'cocina', 15000, null, true),
  ('Edraz', 'cocina', 12000, null, true),
  ('Kelly', 'cocina', 12000, null, true),
  ('Gabriel', 'cocina', 12000, null, true),
  ('Diana', 'loza', 10000, null, true),
  ('Alma', 'loza', 10000, null, true),
  ('Gael', 'sala', 15000, null, true),
  ('Ángela', 'sala', 11000, null, true),
  ('Jenny', 'sala', 11000, null, true),
  ('María Guadalupe', 'barra', 11000, null, true),
  ('Cristian', 'barra', 15000, null, true),
  ('Erick', 'sala', 0, 2500, false)
) as v(name, area, salary, fixed_weekly, gets_tips)
where not exists (select 1 from public.staff s where s.restaurant_id = r.id and s.name = v.name);
