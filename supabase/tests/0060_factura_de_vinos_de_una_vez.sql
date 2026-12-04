-- Prueba de 0060. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Entra como personas reales sin cambiarles nada y usa vinos "prueba 0060 …" que solo viven dentro de la prueba.
-- 1. Guarda todo junto: crea el vino nuevo, da por recibido el renglón del pedido que alcanza completo y suma lo demás.
-- 2. El reintento idéntico (el vino nuevo viene otra vez como nuevo) avisa "repetida" y no suma nada.
-- 3. Forzada, sí suma otra vez.
-- 4. Si un renglón está mal, no entra nada. Un vino que ya no existe o repetido, tampoco.
-- 5. Si falla a media escritura (el caso del 4 dic), se deshace todo: ni botellas ni huella.
-- 6. Dos pedidos en camino del mismo vino: se reciben del más viejo al más nuevo y solo el que cabe completo.
-- 7. Quien no manda en barra no puede.
do $$
declare
  rid uuid; jb uuid; jc uuid; a uuid; b uuid; e uuid; o uuid; o2 uuid; la uuid; lb uuid; e1 uuid; e2 uuid;
  res jsonb; lineas jsonb; n int; fila record; fallo boolean;
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select user_id into jb from public.memberships where restaurant_id = rid and role = 'jefe' and 'barra' = any (areas) order by array_length(areas, 1) limit 1;
  select user_id into jc from public.memberships where restaurant_id = rid and role = 'jefe' and not 'barra' = any (areas) limit 1;
  if (rid is not null and jb is not null and jc is not null) is not true then raise exception 'faltan datos: restaurante, un jefe con barra y uno sin barra'; end if;
  if exists (select 1 from public.wines where restaurant_id = rid and name ilike 'prueba 0060%') then raise exception 'ya hay vinos "prueba 0060"'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', jb, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.wines (restaurant_id, name, stock, cost) values (rid, 'prueba 0060 A', 2, 100) returning id into a;
  insert into public.wines (restaurant_id, name, stock, cost) values (rid, 'prueba 0060 B', 0, 80) returning id into b;
  insert into public.wine_orders (restaurant_id) values (rid) returning id into o;
  insert into public.wine_order_lines (restaurant_id, wine_order_id, wine_id, qty) values (rid, o, a, 3) returning id into la;
  insert into public.wine_order_lines (restaurant_id, wine_order_id, wine_id, qty) values (rid, o, b, 6) returning id into lb;
  lineas := jsonb_build_array(
    jsonb_build_object('wine_id', a, 'nombre', 'PRUEBA 0060 A DOC', 'bodega', null, 'tipo', 'tinto', 'uva', null, 'cantidad', 5, 'costo', 120),
    jsonb_build_object('wine_id', null, 'nombre', ' prueba 0060 C ', 'bodega', null, 'tipo', 'blanco', 'uva', null, 'cantidad', 2, 'costo', 50),
    jsonb_build_object('wine_id', b, 'nombre', 'prueba 0060 B', 'bodega', 'Bodega B', 'tipo', null, 'uva', 'Uva B', 'cantidad', 4, 'costo', 0));

  res := public.guardar_factura_vinos(rid, null, lineas);
  if res <> '{"nuevos": 1, "actualizados": 2, "recibidos": 1}'::jsonb then raise exception '1. resultado inesperado: %', res; end if;
  select * into fila from public.wines where id = a;
  if fila.stock <> 7 or fila.cost <> 120 or fila.color is distinct from 'tinto' then raise exception '1. A quedó en % botellas, costo %, tipo %', fila.stock, fila.cost, fila.color; end if;
  select * into fila from public.wines where id = b;
  if fila.stock <> 4 or fila.cost <> 80 or fila.winery is distinct from 'Bodega B' or fila.grape is distinct from 'Uva B' then raise exception '1. B quedó en % botellas, costo %, bodega %, uva %', fila.stock, fila.cost, fila.winery, fila.grape; end if;
  select * into fila from public.wines where restaurant_id = rid and name = 'prueba 0060 C';
  if fila.stock is distinct from 2 or fila.cost is distinct from 50 or fila.is_new is not true or fila.color is distinct from 'blanco' then raise exception '1. C no nació bien'; end if;
  select count(*) into n from public.wine_order_lines where id = la and received_at is not null;
  if n <> 1 then raise exception '1. el renglón del pedido de A (3 de 5) no quedó recibido'; end if;
  select count(*) into n from public.wine_order_lines where id = lb and received_at is null;
  if n <> 1 then raise exception '1. el renglón del pedido de B (6, llegaron 4) se dio por recibido'; end if;

  res := public.guardar_factura_vinos(rid, null, lineas);
  if res ? 'repetida' is not true then raise exception '2. el reintento no avisó: %', res; end if;
  select count(*) into n from public.wines where restaurant_id = rid and name ilike 'prueba 0060%';
  if n <> 3 then raise exception '2. el reintento creó vinos (hay %)', n; end if;
  select sum(stock) into n from public.wines where restaurant_id = rid and name ilike 'prueba 0060%';
  if n <> 13 then raise exception '2. el reintento movió botellas (suman %)', n; end if;

  res := public.guardar_factura_vinos(rid, null, lineas, true);
  if res <> '{"nuevos": 0, "actualizados": 3, "recibidos": 0}'::jsonb then raise exception '3. resultado inesperado al forzar: %', res; end if;
  select sum(stock) into n from public.wines where restaurant_id = rid and name ilike 'prueba 0060%';
  if n <> 24 then raise exception '3. al forzar las botellas suman % y no 24', n; end if;

  begin
    perform public.guardar_factura_vinos(rid, null, jsonb_build_array(
      jsonb_build_object('wine_id', a, 'nombre', 'x', 'cantidad', 1, 'costo', 10),
      jsonb_build_object('wine_id', null, 'nombre', 'prueba 0060 D', 'cantidad', 0, 'costo', 10)));
    raise exception '4. entró una factura con un renglón en 0 botellas';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.guardar_factura_vinos(rid, null, jsonb_build_array(
      jsonb_build_object('wine_id', a, 'nombre', 'x', 'cantidad', 1, 'costo', 10),
      jsonb_build_object('wine_id', a, 'nombre', 'x', 'cantidad', 2, 'costo', 10)));
    raise exception '4. entró el mismo vino dos veces';
  exception when sqlstate '22023' then null;
  end;
  fallo := false;
  begin
    perform public.guardar_factura_vinos(rid, null, jsonb_build_array(jsonb_build_object('wine_id', gen_random_uuid(), 'nombre', 'x', 'cantidad', 1, 'costo', 10)));
  exception when raise_exception then fallo := sqlerrm like 'Un vino de la factura ya no está%';
  end;
  if not fallo then raise exception '4. entró un vino que no existe'; end if;
  select sum(stock) into n from public.wines where restaurant_id = rid and name ilike 'prueba 0060%';
  if n <> 24 then raise exception '4. una factura rechazada movió botellas (suman %)', n; end if;
  select count(*) into n from public.facturas_vino where restaurant_id = rid;
  if n <> 2 then raise exception '4. hay % huellas y debían ser 2', n; end if;

  -- 5. A (que ya existe) se actualiza y luego el vino nuevo falla por un proveedor que no existe: no debe quedar nada.
  begin
    perform public.guardar_factura_vinos(rid, gen_random_uuid(), jsonb_build_array(
      jsonb_build_object('wine_id', a, 'nombre', 'x', 'cantidad', 3, 'costo', 999),
      jsonb_build_object('wine_id', null, 'nombre', 'prueba 0060 D', 'cantidad', 1, 'costo', 10)));
    raise exception '5. entró una factura con un proveedor que no existe';
  exception when foreign_key_violation then null;
  end;
  select * into fila from public.wines where id = a;
  if fila.stock <> 12 or fila.cost <> 120 then raise exception '5. una factura que falló a la mitad dejó a A en % botellas y costo %', fila.stock, fila.cost; end if;
  select count(*) into n from public.wines where restaurant_id = rid and name ilike 'prueba 0060 D%';
  if n <> 0 then raise exception '5. quedó el vino nuevo de una factura que falló'; end if;
  select count(*) into n from public.facturas_vino where restaurant_id = rid;
  if n <> 2 then raise exception '5. una factura que falló dejó huella (hay %)', n; end if;

  -- 6. Dos pedidos en camino de E: uno viejo de 3 y uno nuevo de 6. Con 7 botellas se recibe el viejo y sobran 4 (no
  --    alcanzan para el de 6); al revés se habría recibido el de 6. Con 9 más, ya se recibe el de 6 y sobran 3.
  insert into public.wines (restaurant_id, name, stock) values (rid, 'prueba 0060 E', 0) returning id into e;
  insert into public.wine_orders (restaurant_id, ordered_on) values (rid, current_date - 7) returning id into o;
  insert into public.wine_orders (restaurant_id, ordered_on) values (rid, current_date) returning id into o2;
  insert into public.wine_order_lines (restaurant_id, wine_order_id, wine_id, qty) values (rid, o2, e, 6) returning id into e2;
  insert into public.wine_order_lines (restaurant_id, wine_order_id, wine_id, qty) values (rid, o, e, 3) returning id into e1;
  res := public.guardar_factura_vinos(rid, null, jsonb_build_array(jsonb_build_object('wine_id', e, 'nombre', 'x', 'cantidad', 7, 'costo', 10)));
  if res <> '{"nuevos": 0, "actualizados": 1, "recibidos": 1}'::jsonb then raise exception '6. resultado inesperado con 7: %', res; end if;
  select count(*) into n from public.wine_order_lines where (id = e1 and received_at is not null) or (id = e2 and received_at is null);
  if n <> 2 then raise exception '6. con 7 botellas no se recibió solo el pedido viejo de 3'; end if;
  select stock into n from public.wines where id = e;
  if n <> 7 then raise exception '6. E quedó en % y debían ser 7', n; end if;
  res := public.guardar_factura_vinos(rid, null, jsonb_build_array(jsonb_build_object('wine_id', e, 'nombre', 'x', 'cantidad', 9, 'costo', 10)));
  if res <> '{"nuevos": 0, "actualizados": 1, "recibidos": 1}'::jsonb then raise exception '6. resultado inesperado con 9: %', res; end if;
  select count(*) into n from public.wine_order_lines where id = e2 and received_at is not null;
  select stock into fila from public.wines where id = e;
  if n <> 1 or fila.stock <> 16 then raise exception '6. con 9 más: pedido de 6 recibido = %, E en % (debían ser 16)', n, fila.stock; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', jc, 'role', 'authenticated')::text, true);
  begin
    perform public.guardar_factura_vinos(rid, null, lineas, true);
    raise exception '7. un jefe sin barra guardó una factura';
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.facturas_vino where restaurant_id = rid;
  if n <> 0 then raise exception '7. un jefe sin barra ve las huellas de facturas'; end if;

  raise exception 'OK: 0060 la factura de vinos se guarda de una vez';
end;
$$;
