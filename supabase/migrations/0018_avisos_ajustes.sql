-- 0018 ajustes de avisos (revision final): solo se guarda una suscripcion por el rpc, maximo 5 por cuenta, mas tiempo a pg_net.

-- La app solo usa guardar_suscripcion (definer); nadie inserta ni actualiza directo.
revoke insert, update on public.push_subscriptions from authenticated;

-- Igual que en 0017, mas: despues de guardar, se conservan las 5 suscripciones mas nuevas de la cuenta.
create or replace function public.guardar_suscripcion(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Inicia sesión';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 2000
     or coalesce(p_p256dh, '') = '' or char_length(p_p256dh) > 200
     or coalesce(p_auth, '') = '' or char_length(p_auth) > 200 then
    raise exception 'Suscripción no válida';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, created_at)
  values (v_uid, p_endpoint, p_p256dh, p_auth, clock_timestamp())
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, created_at = excluded.created_at;
  delete from public.push_subscriptions d
  where d.user_id = v_uid
    and d.id not in (select x.id from public.push_subscriptions x where x.user_id = v_uid order by x.created_at desc limit 5);
end;
$$;
revoke all on function public.guardar_suscripcion(text, text, text) from public, anon;
grant execute on function public.guardar_suscripcion(text, text, text) to authenticated;

-- Igual que en 0017, con 60 s de espera en net.http_post (la funcion manda varios avisos).
create or replace function private.enviar_avisos() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text;
  v_key text;
begin
  select s.decrypted_secret into v_url from vault.decrypted_secrets s where s.name = 'avisos_url';
  select s.decrypted_secret into v_key from vault.decrypted_secrets s where s.name = 'avisos_key';
  if v_url is null or v_key is null
     or not exists (select 1 from public.notificaciones n where n.push and n.push_sent_at is null) then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000);
end;
$$;
revoke all on function private.enviar_avisos() from public, anon, authenticated;
