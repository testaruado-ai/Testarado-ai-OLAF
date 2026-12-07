-- 07 personal: equipo y sueldos semanales de la plantilla de Andrés (28 nov 2026): $37,750 a la semana.
-- Erick es eventual: $2,500 por semana (fixed_weekly) y no recibe propina.
insert into public.staff (restaurant_id, name, area, weekly_salary, fixed_weekly, gets_tips)
select r.id, v.name, v.area, v.salary, v.fixed_weekly, v.gets_tips
from (select id from public.restaurants where slug = 'olaf') r
cross join (values
  ('Paco', 'cocina', 3750, null, true),
  ('Edraz', 'cocina', 3500, null, true),
  ('Kelly', 'cocina', 3000, null, true),
  ('Gabriel', 'cocina', 3000, null, true),
  ('Diana', 'loza', 2500, null, true),
  ('Alma', 'loza', 2500, null, true),
  ('Gael', 'sala', 3750, null, true),
  ('Ángela', 'sala', 3000, null, true),
  ('Jenny', 'sala', 3000, null, true),
  ('María Guadalupe', 'sala', 3500, null, true),
  ('Cristian', 'barra', 3750, null, true),
  ('Erick', 'sala', 0, 2500, false)
) as v(name, area, salary, fixed_weekly, gets_tips)
where not exists (select 1 from public.staff s where s.restaurant_id = r.id and s.name = v.name);
