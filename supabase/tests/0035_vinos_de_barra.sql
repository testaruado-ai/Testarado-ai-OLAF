-- Prueba de 0035 vinos de barra. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Antes de aplicar: pegar 0035 arriba de este bloque en la misma llamada de execute_sql. Después de aplicar: correr solo este bloque.
do $$
declare
  rid uuid;
  nuevos text[] := array['Bolla', 'Ca del Baio', 'La Serena', 'Resalso', 'Valdicava', 'Cordero Katari', 'Fosso',
                         'Irrinia', 'Lupo', 'Mousse Champa', 'Torini', 'Valentina Pecorino', 'Verdicchio', 'Prosecco'];
  n int;
  total numeric;
  antes int;
  resumen text := '';
begin
  select id into rid from public.restaurants where slug = 'olaf';

  -- 1. Los 14 están en Vinos, fuera de carta, con sus 22 botellas.
  select count(*), sum(stock) into n, total from public.wines
   where restaurant_id = rid and name = any (nuevos) and not on_list and cost is null;
  if n <> 14 then raise exception 'esperaba 14 vinos nuevos y hay %', n; end if;
  if total <> 22 then raise exception 'esperaba 22 botellas y hay %', total; end if;
  if not exists (select 1 from public.wines where restaurant_id = rid and name = 'Prosecco' and color = 'espumoso' and stock = 9) then
    raise exception 'Prosecco no quedó como espumoso con 9';
  end if;
  resumen := resumen || '14 vinos con 22 botellas; ';

  -- 2. En Barra ya no queda ningún vino visible.
  select count(*) into n from public.products where restaurant_id = rid and area = 'barra' and section ilike 'vino%' and active;
  if n <> 0 then raise exception 'quedan % vinos visibles en Barra', n; end if;
  resumen := resumen || 'Barra sin vinos; ';

  -- 3. Correrla otra vez no repite nada.
  select count(*) into antes from public.wines where restaurant_id = rid;
  insert into public.wines (restaurant_id, name, color, on_list, cost, stock)
  select p.restaurant_id, p.name, null, false, null, 0
    from public.products p
   where p.restaurant_id = rid and p.area = 'barra' and p.name = any (nuevos)
     and not exists (select 1 from public.wines w where w.restaurant_id = rid and lower(w.name) = lower(p.name));
  select count(*) into n from public.wines where restaurant_id = rid;
  if n <> antes then raise exception 'la segunda vuelta repitió % vinos', n - antes; end if;
  resumen := resumen || 'no repite; ';

  raise exception 'OK: %', resumen;
end $$;
