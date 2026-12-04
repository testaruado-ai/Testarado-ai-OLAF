-- Prueba de 0056. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Usa la semana del 6 de enero de 2020 (sin datos reales) y entra como personas reales sin cambiarles nada.
-- 1. Pedido: el jefe mueve los renglones de su área y no los de otra; no puede agregar a otra área ni borrar el pedido.
-- 2. Faltantes: el jefe aprueba los de su área; pasarlos a "pedido" es del dueño; un jefe sin esa área no los toca.
-- 3. Vinos: los mueve el jefe de barra; un jefe sin barra, no. Los precios de carta solo los cambia el dueño.
-- 4. Conteo de barra: solo dueño y jefe de barra.
-- 5. El dueño puede todo lo anterior.
-- 6. Propina en $0: nace pagada solo para quien no lleva puntos.
-- 7. Señal en vivo (pulsos): la de nómina solo la ve quien recibe ese recibo; la de Finanzas, solo el dueño; una tarea deja la de su área.
do $$
declare
  rid uuid; andres uuid; jc uuid; jb uuid; js uuid;
  pc uuid; pb uuid; o uuid; ic uuid; ib uuid; s uuid; w uuid; inv uuid; st1 uuid; st2 uuid;
  n int; pagada timestamptz; lunes date := date '2020-01-06'; u1 uuid;
  como text;
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select user_id into andres from public.memberships where restaurant_id = rid and role = 'dueno' and username = 'andres';
  select user_id into jc from public.memberships where restaurant_id = rid and role = 'jefe' and 'cocina' = any (areas) and not 'barra' = any (areas) limit 1;
  select user_id into jb from public.memberships where restaurant_id = rid and role = 'jefe' and 'barra' = any (areas) and not 'cocina' = any (areas) limit 1;
  select user_id into js from public.memberships where restaurant_id = rid and role = 'jefe' and areas = array['sala'] limit 1;
  select id into pc from public.products where restaurant_id = rid and area = 'cocina' and active limit 1;
  select id into pb from public.products where restaurant_id = rid and area = 'barra' and active limit 1;
  select id into w from public.wines where restaurant_id = rid limit 1;
  select id into inv from public.inventory_counts where restaurant_id = rid limit 1;
  select id into st1 from public.staff where restaurant_id = rid order by id limit 1;
  select id into st2 from public.staff where restaurant_id = rid order by id offset 1 limit 1;
  if (rid is not null and andres is not null and jc is not null and jb is not null and js is not null
      and pc is not null and pb is not null and w is not null and st1 is not null and st2 is not null) is not true then
    raise exception 'faltan datos: restaurante, dueño, jefes de cocina, barra y sala, productos, un vino o personal';
  end if;
  if exists (select 1 from public.orders where restaurant_id = rid and week_start = lunes)
     or exists (select 1 from public.week_payments where restaurant_id = rid and week = lunes) then
    raise exception 'ya hay datos en la semana del %: elige otra', lunes;
  end if;

  -- Preparación, como el dueño (pasa por las políticas nuevas).
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.orders (restaurant_id, week_start) values (rid, lunes) returning id into o;
  insert into public.order_items (restaurant_id, order_id, product_id, qty, unit, status) values (rid, o, pc, 1, 'pz', 'pendiente') returning id into ic;
  insert into public.order_items (restaurant_id, order_id, product_id, qty, unit, status) values (rid, o, pb, 1, 'pz', 'pendiente') returning id into ib;
  insert into public.shortages (restaurant_id, area, description, status) values (rid, 'cocina', 'prueba 0056', 'capturado') returning id into s;

  -- 1 a 4. Jefe de cocina (sin barra).
  como := 'jefe de cocina';
  perform set_config('request.jwt.claims', json_build_object('sub', jc, 'role', 'authenticated')::text, true);
  update public.order_items set qty = 2 where id = ic;
  get diagnostics n = row_count;
  if n <> 1 then raise exception '1. %: no pudo mover un renglón de su área', como; end if;
  update public.order_items set qty = 2 where id = ib;
  get diagnostics n = row_count;
  if n <> 0 then raise exception '1. %: movió un renglón de barra', como; end if;
  begin
    insert into public.order_items (restaurant_id, order_id, product_id, qty, unit, status) values (rid, o, pb, 3, 'pz', 'pendiente');
    raise exception '1. %: agregó un renglón de barra', como;
  exception when insufficient_privilege then null;
  end;
  delete from public.orders where id = o;
  get diagnostics n = row_count;
  if n <> 0 then raise exception '1. %: borró el pedido de la semana', como; end if;
  update public.shortages set status = 'aprobado' where id = s;
  get diagnostics n = row_count;
  if n <> 1 then raise exception '2. %: no pudo aprobar un faltante de su área', como; end if;
  begin
    update public.shortages set status = 'pedido' where id = s;
    raise exception '2. %: pasó un faltante a pedido', como;
  exception when insufficient_privilege then null;
  end;
  update public.wines set stock = stock where id = w;
  get diagnostics n = row_count;
  if n <> 0 then raise exception '3. %: movió un vino', como; end if;
  if inv is not null then
    update public.inventory_counts set product_id = product_id where id = inv;
    get diagnostics n = row_count;
    if n <> 0 then raise exception '4. %: cambió un conteo de barra', como; end if;
  end if;

  -- Jefe de sala (sin cocina ni barra).
  como := 'jefe de sala';
  perform set_config('request.jwt.claims', json_build_object('sub', js, 'role', 'authenticated')::text, true);
  update public.shortages set status = 'capturado' where id = s;
  get diagnostics n = row_count;
  if n <> 0 then raise exception '2. %: movió un faltante de cocina', como; end if;
  update public.order_items set qty = 5 where id in (ic, ib);
  get diagnostics n = row_count;
  if n <> 0 then raise exception '1. %: movió renglones del pedido', como; end if;

  -- Jefe de barra (sin cocina).
  como := 'jefe de barra';
  perform set_config('request.jwt.claims', json_build_object('sub', jb, 'role', 'authenticated')::text, true);
  update public.order_items set qty = 4 where id = ib;
  get diagnostics n = row_count;
  if n <> 1 then raise exception '1. %: no pudo mover un renglón de barra', como; end if;
  update public.order_items set qty = 4 where id = ic;
  get diagnostics n = row_count;
  if n <> 0 then raise exception '1. %: movió un renglón de cocina', como; end if;
  update public.wines set stock = stock where id = w;
  get diagnostics n = row_count;
  if n <> 1 then raise exception '3. %: no pudo mover un vino', como; end if;
  begin
    update public.wines set glass_price = coalesce(glass_price, 0) + 1 where id = w;
    raise exception '3. %: cambió un precio de carta', como;
  exception when sqlstate 'P0001' then
    if sqlerrm not like 'Solo el dueño%' then raise; end if;
  end;
  if inv is not null then
    update public.inventory_counts set product_id = product_id where id = inv;
    get diagnostics n = row_count;
    if n <> 1 then raise exception '4. %: no pudo cambiar un conteo de barra', como; end if;
  end if;

  -- 5. El dueño.
  como := 'dueño';
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  update public.wines set glass_price = coalesce(glass_price, 0) + 1 where id = w;
  get diagnostics n = row_count;
  if n <> 1 then raise exception '5. %: no pudo cambiar un precio de carta', como; end if;
  update public.shortages set status = 'pedido' where id = s;
  get diagnostics n = row_count;
  if n <> 1 then raise exception '5. %: no pudo pasar un faltante a pedido', como; end if;
  delete from public.orders where id = o;
  get diagnostics n = row_count;
  if n <> 1 then raise exception '5. %: no pudo borrar el pedido de prueba', como; end if;

  -- 6. Propina en $0.
  insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina) values (rid, lunes, st1, 5, 3, 100, 0)
    returning propina_paid_at into pagada;
  if pagada is not null then raise exception '6. con puntos y propina en $0 quedó sellada'; end if;
  insert into public.week_payments (restaurant_id, week, staff_id, dias, puntos, nomina, propina) values (rid, lunes, st2, 5, 0, 100, 0)
    returning propina_paid_at into pagada;
  if pagada is null then raise exception '6. sin puntos no nació pagada'; end if;

  -- 7. Señal en vivo: el pago de arriba dejó la de nómina para esa persona y nadie más la ve; una tarea extra deja la de su área.
  select s.user_id into u1 from public.staff s where s.id = st1;
  if u1 is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', u1, 'role', 'authenticated')::text, true);
    select count(*) into n from public.pulsos where tema = 'nomina';
    if n <> 1 then raise exception '7. la persona no ve la señal de su nómina (ve %)', n; end if;
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', js, 'role', 'authenticated')::text, true);
  select count(*) into n from public.pulsos where tema = 'nomina' and ambito <> js::text;
  if n <> 0 then raise exception '7. alguien ve la señal de nómina de otra persona'; end if;
  select count(*) into n from public.pulsos where tema = 'finanzas';
  if n <> 0 then raise exception '7. un jefe ve la señal de Finanzas'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  select count(*) into n from public.pulsos where tema = 'finanzas';
  if n <> 1 then raise exception '7. el dueño no ve la señal de Finanzas que dejó el pago (ve %)', n; end if;
  reset role;
  insert into public.task_extras (restaurant_id, day, staff_id, area, texto) values (rid, lunes, st1, 'cocina', 'prueba 0056');
  select count(*) into n from public.pulsos where restaurant_id = rid and tema = 'tareas' and ambito = 'cocina';
  if n <> 1 then raise exception '7. la tarea extra no dejó señal en cocina'; end if;

  raise exception 'OK: 0056 candados por área, precios de carta, propina en $0 y señal en vivo';
end;
$$;
