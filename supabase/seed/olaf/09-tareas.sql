-- 09 tareas: checklist real de cierre del local que Andrés hizo con Claude (chat 47), Sala · Cierre, en su orden.
-- Solo la foto de la fachada pide foto. No repite: where not exists por área, momento y texto. Necesita la migración 0024.
insert into public.task_templates (restaurant_id, area, momento, texto, orden, pide_foto)
select r.id, 'sala', 'cierre', v.texto, v.orden, v.orden = 13
from (select id from public.restaurants where slug = 'olaf') r
cross join (values
  (1, 'Checar llave de gas'),
  (2, 'Checar extractor'),
  (3, 'Apagar consola de bocinas'),
  (4, 'Subir lámparas y conectarlas'),
  (5, 'Subir sillas'),
  (6, 'Cerrar ventanas'),
  (7, 'Checar que las ventanas estén bien cerradas'),
  (8, 'Cerrar puerta de acero principal (con sujetador, manija y candado)'),
  (9, 'Apagar todas las luces'),
  (10, 'Bajar switch principal (derecha)'),
  (11, 'Cerrar puerta de madera principal (jalarla hacia ahí y dar tres vueltas)'),
  (12, 'Dejar llave en la caja'),
  (13, 'Tomar foto de fachada de la casa')
) as v(orden, texto)
where not exists (select 1 from public.task_templates t
                  where t.restaurant_id = r.id and t.area = 'sala' and t.momento = 'cierre' and t.texto = v.texto);
