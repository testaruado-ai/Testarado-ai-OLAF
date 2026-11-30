-- 91 faltantes de ejemplo: 6 por aprobar, 4 aprobados y 4 resueltos, con horas relativas al momento de cargar.
-- Productos del catálogo (el nombre exacto liga el product_id) y uno de texto libre ("Hielo en bolsa").
-- No repite filas: salta las descripciones que ya existen en el restaurante.
-- shortcut: las horas no se renuevan al volver a correrlo; para refrescarlas se borran estas filas y se carga otra vez.
with r as (select id from public.restaurants where slug = 'olaf'),
v (area, descr, qty, status, quien, aprobo, hace, aprobado_hace, resuelto_hace) as (values
  ('cocina',   'Pulpo',                              '3 kg',       'capturado', 'Edraz',    null,       interval '25 minutes', null::interval,      null::interval),
  ('barra',    'Gin Hendrick''s',                    '2 bt',       'capturado', 'Cristian', null,       interval '40 minutes', null,                null),
  ('cocina',   'Albahaca italiana',                  '4 manojos',  'capturado', 'Edraz',    null,       interval '1 hour',     null,                null),
  ('barra',    'Hielo en bolsa',                     '6 bolsas',   'capturado', 'Cristian', null,       interval '90 minutes', null,                null),
  ('cocina',   'Queso mozzarella “Remo’s”',          '2 kg',       'capturado', 'Paco',     null,       interval '2 hours',    null,                null),
  ('limpieza', 'Jabón líquido para manos 1 L',       '3 pz',       'capturado', 'Paco',     null,       interval '3 hours',    null,                null),
  ('barra',    'Limón',                              '5 kg',       'aprobado',  'Cristian', 'Cristian', interval '5 hours',    interval '4 hours',  null),
  ('cocina',   'Guanciale “L’Antica”',               '1.5 kg',     'aprobado',  'Edraz',    'Paco',     interval '26 hours',   interval '22 hours', null),
  ('barra',    'Topo Chico',                         '2 cajas',    'aprobado',  'Cristian', 'Andrés',   interval '30 hours',   interval '27 hours', null),
  ('limpieza', 'Papel higiénico Regio Luxury 32 pz', '1 paquete',  'aprobado',  'Paco',     'Paco',     interval '2 days',     interval '47 hours', null),
  ('cocina',   'Parmigiano Reggiano “Zanetti”',      '2 kg',       'resuelto',  'Paco',     'Paco',     interval '3 days',     interval '70 hours', interval '2 days'),
  ('cocina',   'Shiitake',                           '1 kg',       'resuelto',  'Edraz',    'Paco',     interval '4 days',     interval '94 hours', interval '3 days'),
  ('barra',    'Mezcal 400 Conejos',                 '3 bt',       'resuelto',  'Cristian', 'Andrés',   interval '5 days',     interval '4 days',   interval '4 days'),
  ('limpieza', 'Cloro Clorox 3.8 L',                 '2 pz',       'resuelto',  'Paco',     'Paco',     interval '6 days',     interval '5 days',   interval '5 days')
)
insert into public.shortages (restaurant_id, area, product_id, description, qty, status, created_by, approved_by, approved_at, created_at, updated_at)
select r.id, v.area, p.id, v.descr, v.qty, v.status, c.user_id, a.user_id,
       now() - v.aprobado_hace,
       now() - v.hace,
       now() - coalesce(v.resuelto_hace, v.aprobado_hace, v.hace)
from v
cross join r
left join public.products p on p.restaurant_id = r.id and p.area = v.area and p.name = v.descr
left join public.memberships c on c.restaurant_id = r.id and c.display_name = v.quien
left join public.memberships a on a.restaurant_id = r.id and a.display_name = v.aprobo
where not exists (select 1 from public.shortages s where s.restaurant_id = r.id and s.description = v.descr);
