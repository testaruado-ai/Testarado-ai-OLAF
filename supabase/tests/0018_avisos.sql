-- Prueba de 0018 avisos. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, despues de aplicar 0018. Usa a Alma del restaurante 'olaf'.
do $$
declare
  rid uuid;
  alma uuid;
  n int;
  i int;
  resumen text := '';
begin
  select x.id into rid from public.restaurants x where x.slug = 'olaf';
  select m.user_id into alma from public.memberships m where m.restaurant_id = rid and m.username = 'alma';
  if (rid is not null and alma is not null) is not true then raise exception 'faltan datos demo'; end if;
  delete from public.push_subscriptions where user_id = alma or endpoint like 'https://push.example.com/prueba-0018-%';

  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1. authenticated no inserta directo.
  begin
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    values (alma, 'https://push.example.com/prueba-0018-directo', 'k', 'a');
    raise exception 'authenticated inserto directo';
  exception when insufficient_privilege then null;
  end;
  resumen := resumen || 'sin insert directo; ';

  -- 2. La 6.a suscripcion deja 5, las mas nuevas (la 1.a se va).
  for i in 1..6 loop
    perform public.guardar_suscripcion('https://push.example.com/prueba-0018-' || i, 'k', 'a');
  end loop;
  select count(*) into n from public.push_subscriptions x where x.user_id = alma;
  if n <> 5 then raise exception 'quedaron % suscripciones', n; end if;
  select count(*) into n from public.push_subscriptions x where x.endpoint = 'https://push.example.com/prueba-0018-1';
  if n <> 0 then raise exception 'la mas vieja no se borro'; end if;
  select count(*) into n from public.push_subscriptions x where x.endpoint = 'https://push.example.com/prueba-0018-6';
  if n <> 1 then raise exception 'la mas nueva no quedo'; end if;
  resumen := resumen || 'maximo 5';

  reset role;
  raise exception 'OK: %', resumen;
end $$;
