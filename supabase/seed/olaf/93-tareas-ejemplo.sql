-- Ejemplos para el demo; se cambian por el machote de Andrés (pregunta 43)
-- 93 tareas de ejemplo por área y momento. No repite: where not exists por área, momento y texto. Necesita la migración 0024.
insert into public.task_templates (restaurant_id, area, momento, texto, orden)
select r.id, v.area, v.momento, v.texto, v.orden
from (select id from public.restaurants where slug = 'olaf') r
cross join (values
  ('sala', 'apertura', 1, 'Montar mesas y sillas'),
  ('sala', 'apertura', 2, 'Revisar baños'),
  ('sala', 'apertura', 3, 'Prender la música'),
  ('sala', 'limpieza', 1, 'Limpiar mesas y cartas'),
  ('cocina', 'apertura', 1, 'Revisar temperatura de refrigeradores'),
  ('cocina', 'apertura', 2, 'Prender plancha y freidora'),
  ('cocina', 'limpieza', 1, 'Limpiar plancha'),
  ('cocina', 'limpieza', 2, 'Sacar basura'),
  ('cocina', 'cierre', 1, 'Tapar y etiquetar la mise en place'),
  ('barra', 'apertura', 1, 'Cortar fruta y preparar garnish'),
  ('barra', 'apertura', 2, 'Revisar hielo'),
  ('barra', 'limpieza', 1, 'Lavar cristalería y barra'),
  ('barra', 'cierre', 1, 'Cerrar botellas y guardar licores'),
  ('loza', 'limpieza', 1, 'Lavar loza del servicio'),
  ('loza', 'limpieza', 2, 'Limpiar tarja y piso'),
  ('loza', 'cierre', 1, 'Sacar basura y reciclaje')
) as v(area, momento, orden, texto)
where not exists (select 1 from public.task_templates t
                  where t.restaurant_id = r.id and t.area = v.area and t.momento = v.momento and t.texto = v.texto);
