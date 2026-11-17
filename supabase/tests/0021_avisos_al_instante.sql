-- Prueba de 0021 avisos al instante. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo, y con el la llamada HTTP encolada (no sale nada).
-- Correr con execute_sql en una sola llamada, despues de aplicar 0021. Necesita avisos_url y avisos_key en Vault. Usa a Andres (dueno) de 'olaf'.
do $$
declare
  rid uuid;
  andres uuid;
  antes int;
  n int;
  resumen text := '';
begin
  select x.id into rid from public.restaurants x where x.slug = 'olaf';
  select m.user_id into andres from public.memberships m where m.restaurant_id = rid and m.username = 'andres' and m.role = 'dueno';
  if (rid is not null and andres is not null) is not true then raise exception 'faltan datos demo'; end if;
  select count(*) into antes from net.http_request_queue;

  -- 1. Aviso con push: encola una llamada a la funcion avisos en el momento.
  perform private.avisar(rid, andres, 'marca', 'Prueba', 'Prueba 0021', '/olaf', 'prueba-0021', true);
  select count(*) - antes into n from net.http_request_queue;
  if n <> 1 then raise exception 'con push encolo % llamadas, se esperaba 1', n; end if;
  resumen := resumen || 'push al instante; ';

  -- 2. El mismo aviso otra vez (clave repetida): no se inserta, no llama.
  perform private.avisar(rid, andres, 'marca', 'Prueba', 'Prueba 0021', '/olaf', 'prueba-0021', true);
  select count(*) - antes into n from net.http_request_queue;
  if n <> 1 then raise exception 'el aviso repetido llamo otra vez'; end if;
  resumen := resumen || 'repetido no; ';

  -- 3. Aviso solo de campanita: no llama.
  perform private.avisar(rid, andres, 'marca', 'Prueba', 'Prueba 0021', '/olaf', 'prueba-0021-campana', false);
  select count(*) - antes into n from net.http_request_queue;
  if n <> 1 then raise exception 'el aviso sin push llamo'; end if;
  resumen := resumen || 'campanita no';

  raise exception 'OK: %', resumen;
end $$;
