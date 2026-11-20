-- Prueba de 0029 caja. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, después de aplicar 0029. Usuarios de 'olaf' por memberships.username:
-- gael y maria (jefes de sala), paco (jefe de cocina), alma (personal), andres (dueño).
-- Si se corre a menos de unos segundos de las 06:00 locales (cambio de día laboral) puede fallar: repetir.
-- También prueba las políticas del bucket 'caja' con inserts directos en storage.objects (como 0025).
do $$
declare
  rid uuid;
  gael uuid;
  maria uuid;
  paco uuid;
  alma uuid;
  andres uuid;
  hoy date;
  n int;
  nd int;
  c1 uuid;
  c2 uuid;
  c3 uuid;
  u uuid;
  pol text;
  ajena text;
  r record;
  dia_re text := '(dom|lun|mar|mié|jue|vie|sáb) [0-9]{1,2} (ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)';
  foto text;
  resumen text := '';
begin
  select x.id, private.dia_laboral(now(), coalesce(x.settings->>'timezone', 'America/Mexico_City'))
    into rid, hoy from public.restaurants x where x.slug = 'olaf';
  select m.user_id into gael from public.memberships m where m.restaurant_id = rid and m.username = 'gael';
  select m.user_id into maria from public.memberships m where m.restaurant_id = rid and m.username = 'maria';
  select m.user_id into paco from public.memberships m where m.restaurant_id = rid and m.username = 'paco';
  select m.user_id into alma from public.memberships m where m.restaurant_id = rid and m.username = 'alma';
  select m.user_id into andres from public.memberships m where m.restaurant_id = rid and m.username = 'andres';
  if (rid is not null and gael is not null and maria is not null and paco is not null and alma is not null and andres is not null) is not true then
    raise exception 'faltan datos demo';
  end if;
  select count(*) into nd from public.memberships m where m.restaurant_id = rid and m.role = 'dueno';
  foto := rid || '/cortes/' || hoy || '/prueba.jpg';
  pol := rid || '/cortes/' || hoy || '/politica.jpg';

  -- 0. Datos de Olaf: módulo caja una sola vez y 8 categorías en orden.
  select count(*) into n from public.restaurants x, unnest(x.modules) as mm(modulo) where x.id = rid and mm.modulo = 'caja';
  if n <> 1 then raise exception 'modulo caja: %', n; end if;
  if (select x.settings->'gastos_categorias' from public.restaurants x where x.id = rid) is distinct from
     '["Proveedores de cocina","Proveedores de barra","Personal","Gastos fijos","Recursos humanos","Digitales","Marketing","Otros"]'::jsonb then
    raise exception 'categorias';
  end if;
  if private.dia_texto(date '2026-11-18') <> 'mié 18 nov' then raise exception 'dia_texto: %', private.dia_texto(date '2026-11-18'); end if;
  resumen := resumen || 'datos Olaf; ';

  -- storage.protect_delete() bloquea todo delete directo en storage.objects (también el de RLS con 0 filas); local a la transacción.
  perform set_config('storage.allow_delete_query', 'true', true);

  -- Arranque limpio (todo se deshace al final).
  delete from public.notificaciones where restaurant_id = rid and tipo like 'corte\_%';
  delete from public.cortes where restaurant_id = rid;
  delete from public.gastos where restaurant_id = rid;
  delete from public.sales_days where restaurant_id = rid and day between hoy - 8 and hoy + 1;
  delete from storage.objects where bucket_id = 'caja' and name like rid::text || '/%';
  -- Fotos ya subidas (enviar_corte pide la fila en storage.objects, de quien envía y de la carpeta del día).
  ajena := rid || '/cortes/' || (hoy - 1) || '/m.jpg';
  insert into storage.objects (bucket_id, name, owner_id) values
    ('caja', foto, gael::text),
    ('caja', rid || '/cortes/' || (hoy - 2) || '/g2.jpg', gael::text),
    ('caja', rid || '/cortes/' || (hoy - 7) || '/m.jpg', maria::text),
    ('caja', ajena, maria::text),
    ('caja', rid || '/cortes/' || (hoy - 1) || '/m2.jpg', maria::text);

  -- 1. Gael envía el corte de hoy: queda pendiente y cada dueño recibe el aviso exacto.
  perform set_config('request.jwt.claims', json_build_object('sub', gael, 'role', 'authenticated')::text, true);
  set local role authenticated;
  c1 := public.enviar_corte(rid, hoy, 1000.50, 200, 300.25, 400, '  prueba  ', foto);
  reset role;
  select * into r from public.cortes where id = c1;
  if (r.estado = 'pendiente' and r.subido_por = gael and r.day = hoy and r.cash = 1000.50 and r.cash_tips = 200
      and r.debit = 300.25 and r.credit = 400 and r.nota = 'prueba' and r.foto = foto) is not true then
    raise exception 'corte pendiente: %', row_to_json(r);
  end if;
  select count(*) into n from public.notificaciones x
  join public.memberships m on m.user_id = x.user_id and m.restaurant_id = x.restaurant_id and m.role = 'dueno'
  where x.restaurant_id = rid and x.tipo = 'corte_listo' and x.push
    and x.cuerpo = 'Corte del ' || private.dia_texto(hoy) || ' listo para aprobar' and x.cuerpo ~ ('^Corte del ' || dia_re || ' listo para aprobar$');
  if n <> nd then raise exception 'aviso a duenos: % de %', n, nd; end if;
  resumen := resumen || 'enviar y avisar; ';

  -- 2. Enviar otra vez el mismo día lo reemplaza: sigue habiendo un solo corte, mismo id, con los montos nuevos.
  perform set_config('request.jwt.claims', json_build_object('sub', gael, 'role', 'authenticated')::text, true);
  set local role authenticated;
  c2 := public.enviar_corte(rid, hoy, 1100, 210, 310, 410, null, foto);
  reset role;
  select count(*) into n from public.cortes where restaurant_id = rid and day = hoy;
  if n <> 1 or c2 <> c1 then raise exception 'reemplazo: n=% ids % %', n, c1, c2; end if;
  select * into r from public.cortes where id = c1;
  if (r.cash = 1100 and r.credit = 410 and r.nota is null and r.estado = 'pendiente') is not true then
    raise exception 'montos reemplazados: %', row_to_json(r);
  end if;
  resumen := resumen || 'reemplazo; ';

  -- 3. Paco (jefe de cocina) y Alma (personal) no pueden enviar. Foto de otro restaurante: no vale.
  perform set_config('request.jwt.claims', json_build_object('sub', paco, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.enviar_corte(rid, hoy, 1, 1, 1, 1, null, foto);
    raise exception 'paco envio';
  exception when others then
    if sqlerrm not like '%Solo un jefe de sala o el dueño suben el corte%' then raise; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.enviar_corte(rid, hoy, 1, 1, 1, 1, null, foto);
    raise exception 'alma envio';
  exception when others then
    if sqlerrm not like '%Solo un jefe de sala o el dueño suben el corte%' then raise; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', gael, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.enviar_corte(rid, hoy - 1, 1, 1, 1, 1, null, gen_random_uuid() || '/cortes/x.jpg');
    raise exception 'acepto foto de otro restaurante';
  exception when others then
    if sqlerrm not like '%Falta la foto del corte%' then raise; end if;
  end;
  begin
    perform public.enviar_corte(rid, hoy - 1, 1, 1, 1, 1, null, ajena);  -- foto de María
    raise exception 'acepto la foto de otra persona';
  exception when others then
    if sqlerrm not like '%Falta la foto del corte%' then raise; end if;
  end;
  begin
    perform public.enviar_corte(rid, hoy, 1, 1, 1, 1, null, rid || '/cortes/' || (hoy - 2) || '/g2.jpg');  -- suya, de otro día
    raise exception 'acepto la foto de otro dia';
  exception when others then
    if sqlerrm not like '%Falta la foto del corte%' then raise; end if;
  end;
  begin
    perform public.enviar_corte(rid, hoy, 1, 1, 1, 1, null, rid || '/cortes/' || hoy || '/no_existe.jpg');
    raise exception 'acepto una foto que no existe';
  exception when others then
    if sqlerrm not like '%Falta la foto del corte%' then raise; end if;
  end;
  begin
    perform public.enviar_corte(rid, hoy, 'NaN'::numeric, 1, 1, 1, null, foto);
    raise exception 'acepto NaN';
  exception when others then
    if sqlerrm not like '%Revisa los montos%' then raise; end if;
  end;
  resumen := resumen || 'paco y alma no; ';

  -- 4. Hace 8 días y mañana fallan; hace 7 días funciona (María).
  begin
    perform public.enviar_corte(rid, hoy - 8, 1, 1, 1, 1, null, rid || '/cortes/x.jpg');
    raise exception 'acepto hace 8 dias';
  exception when others then
    if sqlerrm not like '%Ese día no se puede%' then raise; end if;
  end;
  begin
    perform public.enviar_corte(rid, hoy + 1, 1, 1, 1, 1, null, rid || '/cortes/x.jpg');
    raise exception 'acepto manana';
  exception when others then
    if sqlerrm not like '%Ese día no se puede%' then raise; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', maria, 'role', 'authenticated')::text, true);
  set local role authenticated;
  c3 := public.enviar_corte(rid, hoy - 7, 50, 5, 40, 30, null, rid || '/cortes/' || (hoy - 7) || '/m.jpg');
  reset role;
  select count(*) into n from public.cortes where restaurant_id = rid;
  if n <> 2 then raise exception 'cortes tras 4: %', n; end if;
  resumen := resumen || 'limites de dia; ';

  -- 5. Gael no puede aprobar ni rechazar, ni escribir cortes directo (sin permiso de tabla). Alma y Paco no ven cortes; Gael sí.
  perform set_config('request.jwt.claims', json_build_object('sub', gael, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.aprobar_corte(c1);
    raise exception 'gael aprobo';
  exception when others then
    if sqlerrm not like '%Solo el dueño aprueba cortes%' then raise; end if;
  end;
  begin
    perform public.rechazar_corte(c1, 'no');
    raise exception 'gael rechazo';
  exception when others then
    if sqlerrm not like '%Solo el dueño aprueba cortes%' then raise; end if;
  end;
  begin
    update public.cortes set estado = 'aprobado' where id = c1;
    raise exception 'gael actualizo cortes directo';
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.cortes where restaurant_id = rid;
  if n <> 2 then raise exception 'gael ve cortes: %', n; end if;
  reset role;
  foreach u in array array[paco, alma] loop
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.cortes where restaurant_id = rid;
    reset role;
    if n <> 0 then raise exception 'sin area de sala ve cortes: %', n; end if;
  end loop;
  select count(*) into n from public.cortes where id = c1 and estado = 'pendiente';
  if n <> 1 then raise exception 'corte cambio sin permiso'; end if;
  resumen := resumen || 'gael no aprueba; ';

  -- 6. Andrés aprueba: sales_days queda igual a los montos, avisa a Gael, y reenviar ese día falla.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.aprobar_corte(c1);
  reset role;
  select count(*) into n from public.sales_days
  where restaurant_id = rid and day = hoy and cash = 1100 and cash_tips = 210 and debit = 310 and credit = 410;
  if n <> 1 then raise exception 'sales_days tras aprobar: %', n; end if;
  select * into r from public.cortes where id = c1;
  if (r.estado = 'aprobado' and r.revisado_por = andres and r.revisado_at is not null) is not true then
    raise exception 'corte aprobado: %', row_to_json(r);
  end if;
  select count(*) into n from public.notificaciones x
  where x.user_id = gael and x.tipo = 'corte_aprobado' and x.push
    and x.cuerpo = 'Tu corte del ' || private.dia_texto(hoy) || ' fue aprobado';
  if n <> 1 then raise exception 'aviso aprobado: %', n; end if;
  -- Aprobar encima de una venta ya capturada: se sobrescribe (el corte manda). María lo sube, Andrés lo aprueba, sin duplicar el día.
  insert into public.sales_days (restaurant_id, day, cash, cash_tips, debit, credit) values (rid, hoy - 7, 9, 9, 9, 9);
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.aprobar_corte(c3);
  reset role;
  select count(*) into n from public.sales_days
  where restaurant_id = rid and day = hoy - 7 and cash = 50 and cash_tips = 5 and debit = 40 and credit = 30;
  if n <> 1 then raise exception 'upsert sobre venta existente: %', n; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', gael, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.enviar_corte(rid, hoy, 1, 1, 1, 1, null, foto);
    raise exception 'reenvio de aprobado';
  exception when others then
    if sqlerrm not like '%Ese corte ya fue aprobado%' then raise; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.aprobar_corte(c1);
    raise exception 'aprobo dos veces';
  exception when others then
    if sqlerrm not like '%Ese corte ya fue aprobado%' then raise; end if;
  end;
  reset role;
  resumen := resumen || 'aprobar; ';

  -- 7. Rechazar: motivo vacío falla; con motivo deja rechazado, avisa con el motivo y quien lo subió puede reenviar.
  -- c3 ya está aprobado: se prepara otro pendiente de María en hoy - 1.
  perform set_config('request.jwt.claims', json_build_object('sub', maria, 'role', 'authenticated')::text, true);
  set local role authenticated;
  c3 := public.enviar_corte(rid, hoy - 1, 10, 1, 2, 3, null, rid || '/cortes/' || (hoy - 1) || '/m.jpg');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.rechazar_corte(c3, '   ');
    raise exception 'rechazo sin motivo';
  exception when others then
    if sqlerrm not like '%Escribe el motivo%' then raise; end if;
  end;
  perform public.rechazar_corte(c3, 'Foto borrosa');
  reset role;
  select * into r from public.cortes where id = c3;
  if (r.estado = 'rechazado' and r.motivo = 'Foto borrosa' and r.revisado_por = andres) is not true then
    raise exception 'corte rechazado: %', row_to_json(r);
  end if;
  select count(*) into n from public.notificaciones x
  where x.user_id = maria and x.tipo = 'corte_rechazado' and x.push
    and x.cuerpo = 'Tu corte del ' || private.dia_texto(hoy - 1) || ' se rechazó: Foto borrosa';
  if n <> 1 then raise exception 'aviso rechazado: %', n; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', maria, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.enviar_corte(rid, hoy - 1, 11, 1, 2, 3, null, rid || '/cortes/' || (hoy - 1) || '/m2.jpg');
  reset role;
  select * into r from public.cortes where id = c3;
  if (r.estado = 'pendiente' and r.motivo is null and r.revisado_por is null and r.cash = 11) is not true then
    raise exception 'reenvio tras rechazo: %', row_to_json(r);
  end if;
  resumen := resumen || 'rechazar; ';

  -- 8. gastos. Gael: vale con foto sí; sin foto no; origen dueno no; de hace 8 días no.
  perform set_config('request.jwt.claims', json_build_object('sub', gael, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.gastos (restaurant_id, day, monto, concepto, origen, foto)
  values (rid, hoy, 150.75, 'Tortillas', 'tarjeta', rid || '/gastos/' || hoy || '/v.jpg');
  begin
    insert into public.gastos (restaurant_id, day, monto, concepto, origen) values (rid, hoy, 10, 'Sin foto', 'tarjeta');
    raise exception 'vale sin foto paso';
  exception when check_violation then null;
  end;
  begin
    insert into public.gastos (restaurant_id, day, monto, concepto, categoria, origen)
    values (rid, hoy, 10, 'Del dueno', 'Otros', 'dueno');
    raise exception 'gael inserto origen dueno';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.gastos (restaurant_id, day, monto, concepto, origen, foto, created_at)
    values (rid, hoy, 10, 'Fecha falsa', 'tarjeta', rid || '/gastos/x.jpg', now() - interval '3 days');
    raise exception 'gael escribio created_at';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.gastos (restaurant_id, day, monto, concepto, origen, foto)
    values (rid, hoy - 8, 10, 'Viejo', 'tarjeta', rid || '/gastos/x.jpg');
    raise exception 'gael inserto vale de hace 8 dias';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Andrés anota un gasto propio y ve todo (2); Gael ve solo el vale (1); Alma y Paco ven 0.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.gastos (restaurant_id, day, monto, concepto, categoria, origen)
  values (rid, hoy, 800, 'Carne', 'Proveedores de cocina', 'dueno');
  select count(*) into n from public.gastos where restaurant_id = rid;
  if n <> 2 then raise exception 'andres ve gastos: %', n; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', gael, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.gastos where restaurant_id = rid;
  if n <> 1 then raise exception 'gael ve gastos: %', n; end if;
  reset role;
  foreach u in array array[alma, paco] loop
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.gastos where restaurant_id = rid;
    reset role;
    if n <> 0 then raise exception 'sin area de sala ve vales: %', n; end if;
  end loop;
  -- Maria ve el vale de Gael pero no lo puede borrar (no es suyo); Gael borra el suyo (mismo día) y no toca el gasto del dueño.
  perform set_config('request.jwt.claims', json_build_object('sub', maria, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.gastos where restaurant_id = rid;
  get diagnostics n = row_count;
  reset role;
  if n <> 0 then raise exception 'maria borro vales ajenos: %', n; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', gael, 'role', 'authenticated')::text, true);
  set local role authenticated;
  delete from public.gastos where restaurant_id = rid;
  get diagnostics n = row_count;
  reset role;
  if n <> 1 then raise exception 'gael borra su vale: %', n; end if;
  select count(*) into n from public.gastos where restaurant_id = rid and origen = 'dueno';
  if n <> 1 then raise exception 'gasto del dueno sigue: %', n; end if;
  resumen := resumen || 'gastos y vales; ';

  -- 9. Bucket caja (políticas de storage.objects). Gael sube a su restaurante; Paco, Alma y rutas raras no.
  perform set_config('request.jwt.claims', json_build_object('sub', gael, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into storage.objects (bucket_id, name, owner_id) values ('caja', pol, gael::text);
  begin
    insert into storage.objects (bucket_id, name, owner_id)
    values ('caja', gen_random_uuid() || '/cortes/' || hoy || '/x.jpg', gael::text);
    raise exception 'gael subio a otro restaurante';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('caja', 'basura/x.jpg', gael::text);
    raise exception 'gael subio ruta rara';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('caja', rid || '/otra/' || hoy || '/x.jpg', gael::text);
    raise exception 'gael subio a otra carpeta';
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from storage.objects where bucket_id = 'caja' and name = pol;
  if n <> 1 then raise exception 'gael ve su foto: %', n; end if;
  reset role;
  foreach u in array array[paco, alma] loop
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin
      insert into storage.objects (bucket_id, name, owner_id) values ('caja', rid || '/cortes/' || hoy || '/p.jpg', u::text);
      raise exception 'sin area de sala subio foto';
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;
  -- María no ve ni borra la foto de Gael; Andrés la ve.
  perform set_config('request.jwt.claims', json_build_object('sub', maria, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from storage.objects where bucket_id = 'caja' and name = pol;
  if n <> 0 then raise exception 'maria ve la foto de gael: %', n; end if;
  delete from storage.objects where bucket_id = 'caja' and name = pol;
  get diagnostics n = row_count;
  reset role;
  if n <> 0 then raise exception 'maria borro la foto de gael: %', n; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from storage.objects where bucket_id = 'caja' and name = pol;
  reset role;
  if n <> 1 then raise exception 'andres ve la foto: %', n; end if;
  resumen := resumen || 'bucket caja; ';

  raise exception 'OK: 0029 (%)', resumen;
end;
$$;
