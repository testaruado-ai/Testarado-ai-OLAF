-- 90 datos de ejemplo: la función public.demo_refresh vive en la migración 0006 (es un objeto del esquema).
-- Este archivo la llama para Olaf. Solo corre con un rol que pueda ejecutarla (service_role o el SQL editor).
select public.demo_refresh((select id from public.restaurants where slug = 'olaf'));
