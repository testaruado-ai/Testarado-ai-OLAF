-- Prueba de 0044. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Crea un faltante, lo pasa por aprobado → pedido → resuelto y revisa la actividad de cada paso.
do $$
declare
  rid uuid; s uuid; t text;
begin
  select id into rid from public.restaurants where slug = 'olaf';
  insert into public.shortages (restaurant_id, area, description) values (rid, 'cocina', 'Prueba 0044') returning id into s;
  update public.shortages set status = 'aprobado' where id = s;
  update public.shortages set status = 'pedido' where id = s;
  update public.shortages set status = 'resuelto' where id = s;
  select string_agg(tipo, ',' order by tipo) into t from public.actividad where restaurant_id = rid and objeto = 'Prueba 0044';
  if t is distinct from 'faltante,faltante_aprobado,faltante_llego,faltante_pedido' then raise exception 'actividad: %', t; end if;
  begin
    update public.shortages set status = 'otro' where id = s;
    raise exception 'el check dejó pasar un estado inválido';
  exception when check_violation then null;
  end;
  raise exception 'OK: %', t;
end;
$$;
