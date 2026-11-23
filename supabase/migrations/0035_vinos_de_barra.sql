-- 0035 vinos de barra: el vino se cuenta solo en Vinos (spec 2026-11-22-barra-vinos-editables-design; aprobada por Alex el 2026-11-22).
-- Solo datos, sin cambios de esquema. Pasa a Vinos los 14 vinos de Barra que no existían ahí, con su último conteo
-- (botellas + abierta), fuera de carta y sin costo; luego oculta en Barra las secciones "Vino…" (se regresan con active = true).
-- Idempotente: no repite un vino que ya exista con el mismo nombre.
do $$
declare
  rid uuid;
begin
  select id into rid from public.restaurants where slug = 'olaf';
  if rid is null then
    return;
  end if;

  insert into public.wines (restaurant_id, name, color, on_list, cost, stock)
  select p.restaurant_id,
         p.name,
         case lower(p.section)
           when 'vino tinto' then 'tinto'
           when 'vino blanco' then 'blanco'
           when 'vino rosado' then 'rosado'
           when 'vino espumoso' then 'espumoso'
         end,
         false,
         null,
         coalesce((select c.bottles + c.points
                     from public.inventory_counts c
                    where c.product_id = p.id
                    order by c.counted_on desc, c.created_at desc
                    limit 1), 0)
    from public.products p
   where p.restaurant_id = rid
     and p.area = 'barra'
     and p.name in ('Bolla', 'Ca del Baio', 'La Serena', 'Resalso', 'Valdicava', 'Cordero Katari', 'Fosso',
                    'Irrinia', 'Lupo', 'Mousse Champa', 'Torini', 'Valentina Pecorino', 'Verdicchio', 'Prosecco')
     and not exists (select 1 from public.wines w where w.restaurant_id = rid and lower(w.name) = lower(p.name));

  update public.products
     set active = false
   where restaurant_id = rid and area = 'barra' and section ilike 'vino%' and active;
end $$;
