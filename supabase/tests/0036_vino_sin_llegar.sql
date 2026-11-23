-- Prueba de 0036 vino sin llegar. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Antes de aplicar: pegar 0036 arriba de este bloque en la misma llamada de execute_sql. Después de aplicar: correr solo este bloque.
do $$
declare
  rid uuid;
  tz text;
  v_d date;
  ahora timestamptz;
  w uuid;
  sup uuid;
  o uuid;
  o2 uuid;
  n int;
  esperados int;
  texto text;
  resumen text := '';
begin
  select id, coalesce(settings->>'timezone', 'America/Mexico_City') into rid, tz from public.restaurants where slug = 'olaf';
  v_d := (now() at time zone tz)::date;
  ahora := (v_d + time '12:00') at time zone tz;
  select id, supplier_id into w, sup from public.wines where restaurant_id = rid and name = 'Violante';
  select count(*) into esperados from public.memberships
   where restaurant_id = rid and (role = 'dueno' or (role = 'jefe' and 'barra' = any(areas)));

  -- 1. Pedido de hace 4 días con un renglón sin recibir: un aviso por persona, por la tarea de avisos de siempre.
  insert into public.wine_orders (restaurant_id, supplier_id, ordered_on) values (rid, sup, v_d - 4) returning id into o;
  insert into public.wine_order_lines (restaurant_id, wine_order_id, wine_id, qty, unit_cost) values (rid, o, w, 2, 100);
  perform private.recordatorios_pedido(ahora);
  select count(*), min(cuerpo) into n, texto from public.notificaciones where clave = 'vino_sin_llegar:' || o || ':' || v_d;
  if n <> esperados then raise exception 'esperaba % avisos y hay %', esperados, n; end if;
  if texto not like '%faltan 2 botellas (Violante).' then raise exception 'texto: %', texto; end if;
  resumen := resumen || n || ' avisos: "' || texto || '"; ';

  -- 2. Otra vuelta el mismo día no repite.
  if private.recordatorios_vino(ahora) <> 0 then raise exception 'repitió el aviso'; end if;
  resumen := resumen || 'no repite; ';

  -- 3. Antes de las 10:00 no avisa.
  if private.recordatorios_vino(((v_d + 1) + time '09:00') at time zone tz) <> 0 then raise exception 'avisó antes de las 10'; end if;
  resumen := resumen || 'antes de las 10 no; ';

  -- 4. Ya recibido: al día siguiente no avisa.
  update public.wine_order_lines set received_at = now() where wine_order_id = o;
  if private.recordatorios_vino(((v_d + 1) + time '12:00') at time zone tz) <> 0 then raise exception 'avisó un pedido recibido'; end if;
  resumen := resumen || 'recibido no; ';

  -- 5. Pedido de ayer: todavía no avisa.
  insert into public.wine_orders (restaurant_id, supplier_id, ordered_on) values (rid, sup, v_d - 1) returning id into o2;
  insert into public.wine_order_lines (restaurant_id, wine_order_id, wine_id, qty, unit_cost) values (rid, o2, w, 1, 100);
  if private.recordatorios_vino(ahora) <> 0 then raise exception 'avisó antes de 3 días'; end if;
  resumen := resumen || 'menos de 3 días no; ';

  raise exception 'OK: %', resumen;
end $$;
