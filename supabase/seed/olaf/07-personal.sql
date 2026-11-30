-- 07 personal: equipo y sueldos mensuales de la plantilla de Andrés (28 nov 2026): $151,000 al mes, semanal = mensual ÷ 4.
-- Erick es eventual: $2,500 por semana (fixed_weekly) y no recibe propina.
insert into public.staff (restaurant_id, name, area, monthly_salary, fixed_weekly, gets_tips)
select r.id, v.name, v.area, v.salary, v.fixed_weekly, v.gets_tips
from (select id from public.restaurants where slug = 'olaf') r
cross join (values
  ('Paco', 'cocina', 15000, null, true),
  ('Edraz', 'cocina', 14000, null, true),
  ('Kelly', 'cocina', 12000, null, true),
  ('Gabriel', 'cocina', 12000, null, true),
  ('Diana', 'loza', 10000, null, true),
  ('Alma', 'loza', 10000, null, true),
  ('Gael', 'sala', 15000, null, true),
  ('Ángela', 'sala', 12000, null, true),
  ('Jenny', 'sala', 12000, null, true),
  ('María Guadalupe', 'sala', 14000, null, true),
  ('Cristian', 'barra', 15000, null, true),
  ('Erick', 'sala', 0, 2500, false)
) as v(name, area, salary, fixed_weekly, gets_tips)
where not exists (select 1 from public.staff s where s.restaurant_id = r.id and s.name = v.name);
