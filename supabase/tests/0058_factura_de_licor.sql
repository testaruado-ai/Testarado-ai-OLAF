-- Prueba de 0058. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- 1. Quien manda en barra sube una factura (con foto y categoría), la ve y la puede borrar el mismo día.
-- 2. Un jefe sin barra no puede subirla ni verla.
-- 3. Sin foto, sin categoría o con otra categoría no entra. Los vales del jefe de sala siguen igual.
-- 4. El dueño la ve.
-- 5. Un jefe solo de barra ve las facturas y su actividad, pero no los vales ni los gastos del dueño, y no borra la factura de otro.
--    Hoy no hay un jefe solo de barra: dentro de la prueba se le dejan esas áreas a un jefe sin barra ni sala (se deshace sola).
do $$
declare
  rid uuid; andres uuid; jb uuid; jc uuid; js uuid; hoy date; f uuid; n int; ruta text;
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select private.dia_caja(rid, now()) into hoy;
  select user_id into andres from public.memberships where restaurant_id = rid and role = 'dueno' and username = 'andres';
  select user_id into jb from public.memberships where restaurant_id = rid and role = 'jefe' and 'barra' = any (areas) order by array_length(areas, 1) limit 1;
  select user_id into jc from public.memberships where restaurant_id = rid and role = 'jefe' and not 'barra' = any (areas) and not 'sala' = any (areas) limit 1;
  select user_id into js from public.memberships where restaurant_id = rid and role = 'jefe' and areas = array['sala'] limit 1;
  if (rid is not null and andres is not null and jb is not null and jc is not null and js is not null) is not true then raise exception 'faltan datos'; end if;
  ruta := rid || '/gastos/' || hoy || '/' || gen_random_uuid() || '.jpg';

  perform set_config('request.jwt.claims', json_build_object('sub', jb, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if not private.foto_caja(rid::text, false) then raise exception '1. quien manda en barra no puede subir la foto'; end if;
  insert into public.gastos (restaurant_id, day, monto, concepto, categoria, origen, foto)
    values (rid, hoy, 1234.5, 'prueba 0058', 'Proveedores de barra', 'factura', ruta) returning id into f;
  select count(*) into n from public.gastos where id = f;
  if n <> 1 then raise exception '1. quien la subió no ve su factura'; end if;
  begin
    insert into public.gastos (restaurant_id, day, monto, concepto, categoria, origen) values (rid, hoy, 10, 'prueba 0058', 'Proveedores de barra', 'factura');
    raise exception '3. entró una factura sin foto';
  exception when check_violation then null;
  end;
  begin
    insert into public.gastos (restaurant_id, day, monto, concepto, origen, foto) values (rid, hoy, 10, 'prueba 0058', 'factura', ruta);
    raise exception '3. entró una factura sin categoría';
  exception when check_violation then null;
  end;
  begin
    insert into public.gastos (restaurant_id, day, monto, concepto, categoria, origen, foto) values (rid, hoy - 30, 10, 'prueba 0058', 'Proveedores de barra', 'factura', ruta);
    raise exception '1. entró una factura de hace un mes';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', jc, 'role', 'authenticated')::text, true);
  if private.foto_caja(rid::text, false) then raise exception '2. un jefe sin barra ni sala puede subir fotos de caja'; end if;
  select count(*) into n from public.gastos where id = f;
  if n <> 0 then raise exception '2. un jefe sin barra ve la factura'; end if;
  begin
    insert into public.gastos (restaurant_id, day, monto, concepto, categoria, origen, foto) values (rid, hoy, 10, 'prueba 0058', 'Proveedores de barra', 'factura', ruta);
    raise exception '2. un jefe sin barra subió una factura';
  exception when insufficient_privilege then null;
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', js, 'role', 'authenticated')::text, true);
  select count(*) into n from public.gastos where id = f;
  if n <> 0 then raise exception '2. un jefe de sala sin barra ve la factura'; end if;
  insert into public.gastos (restaurant_id, day, monto, concepto, origen, foto) values (rid, hoy, 10, 'prueba 0058 vale', 'tarjeta', ruta);
  select count(*) into n from public.gastos where concepto = 'prueba 0058 vale';
  if n <> 1 then raise exception '3. el jefe de sala no ve su vale'; end if;

  reset role;
  update public.memberships set areas = array['barra'] where restaurant_id = rid and user_id = jc;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', jc, 'role', 'authenticated')::text, true);
  select count(*) into n from public.gastos where id = f;
  if n <> 1 then raise exception '5. un jefe solo de barra no ve la factura'; end if;
  select count(*) into n from public.gastos where restaurant_id = rid and origen <> 'factura';
  if n <> 0 then raise exception '5. un jefe solo de barra ve % vales o gastos del dueño', n; end if;
  delete from public.gastos where id = f;
  get diagnostics n = row_count;
  if n <> 0 then raise exception '5. un jefe de barra borró la factura de otro'; end if;
  begin
    insert into public.gastos (restaurant_id, day, monto, concepto, origen, foto) values (rid, hoy, 10, 'prueba 0058', 'tarjeta', ruta);
    raise exception '5. un jefe solo de barra subió un vale';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.gastos (restaurant_id, day, monto, concepto, categoria, origen, foto) values (rid, hoy, 10, 'prueba 0058', 'Proveedores de cocina', 'factura', ruta);
    raise exception '3. entró una factura con otra categoría';
  exception when check_violation then null;
  end;
  select count(*) into n from public.actividad where restaurant_id = rid and tipo = 'gasto' and objeto = 'prueba 0058' and area = 'barra';
  if n <> 1 then raise exception '5. quien manda en barra no ve la actividad de la factura (ve %)', n; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  select count(*) into n from public.gastos where id = f and categoria = 'Proveedores de barra' and origen = 'factura';
  if n <> 1 then raise exception '4. el dueño no ve la factura'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', jb, 'role', 'authenticated')::text, true);
  delete from public.gastos where id = f;
  get diagnostics n = row_count;
  if n <> 1 then raise exception '1. quien la subió no pudo borrarla el mismo día'; end if;

  raise exception 'OK: 0058 factura de licor';
end;
$$;
