-- 0017 avisos: campanita y notificaciones al celular (aprobada por Alex el 2026-11-16).
-- 1. Todos los avisos los crea la base (triggers y private.recordatorios) en notificaciones; unique (user_id, clave) = nunca repetidos.
-- 2. Cada quien lee y marca leidos solo los suyos. Nadie inserta ni borra desde la app.
-- 3. pg_cron cada 5 min: recordatorios y luego pg_net llama a la funcion avisos (url y llave en Vault, nunca aqui).
-- Ajuste opcional en restaurants.settings->'asistencia': cierre "HH:MM" (23:00 por omision) para los turnos de cierre.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create table public.notificaciones (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null check (tipo in ('recibo_listo', 'entrada', 'salida', 'marca', 'sin_salida', 'recibo_firmado', 'sin_salida_equipo')),
  titulo text not null,
  cuerpo text not null,
  url text not null,
  clave text not null,
  push boolean not null,  -- true = tambien al celular
  created_at timestamptz not null default now(),
  read_at timestamptz,
  push_sent_at timestamptz,
  unique (user_id, clave)
);
create index on public.notificaciones (user_id, created_at desc);
create index on public.notificaciones (push_sent_at) where push and push_sent_at is null;
create index on public.notificaciones (restaurant_id);

-- Mismo endurecimiento que las demas tablas: solo leer y marcar leido.
revoke all on public.notificaciones from anon, authenticated;
grant select, update (read_at) on public.notificaciones to authenticated;
alter table public.notificaciones enable row level security;
create policy notificaciones_select on public.notificaciones for select to authenticated
  using (user_id = (select auth.uid()));
create policy notificaciones_update on public.notificaciones for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Campanita en vivo (Realtime respeta la RLS de select).
alter publication supabase_realtime add table public.notificaciones;

-- Una fila por aparato (endpoint). La lee la funcion avisos con la llave de servicio.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions (user_id);

revoke all on public.push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_select on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy push_subscriptions_insert on public.push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy push_subscriptions_update on public.push_subscriptions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy push_subscriptions_delete on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

-- Guardar la suscripcion de este aparato. Si el endpoint ya era de otra cuenta, pasa a quien llama (decision 7).
create function public.guardar_suscripcion(p_endpoint text, p_p256dh text, p_auth text) returns void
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
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (v_uid, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;
revoke all on function public.guardar_suscripcion(text, text, text) from public, anon;
grant execute on function public.guardar_suscripcion(text, text, text) to authenticated;

-- "la semana del 9 al 15 de noviembre" / "la semana del 30 de noviembre al 6 de diciembre".
create function private.semana_texto(p_lunes date) returns text
language sql immutable set search_path = '' as $$
  select 'la semana del ' || extract(day from p_lunes)::int
    || case when extract(month from p_lunes) = extract(month from p_lunes + 6) then ''
            else ' de ' || x.m[extract(month from p_lunes)::int] end
    || ' al ' || extract(day from p_lunes + 6)::int || ' de ' || x.m[extract(month from p_lunes + 6)::int]
  from (select array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
                     'septiembre', 'octubre', 'noviembre', 'diciembre'] as m) x;
$$;

-- Un aviso; si ya existe esa clave para esa cuenta, no hace nada.
create function private.avisar(p_restaurant uuid, p_user uuid, p_tipo text, p_titulo text, p_cuerpo text,
  p_url text, p_clave text, p_push boolean) returns void
language sql set search_path = '' as $$
  insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
  values (p_restaurant, p_user, p_tipo, p_titulo, p_cuerpo, p_url, p_clave, p_push)
  on conflict (user_id, clave) do nothing;
$$;

-- Recibo listo: a la cuenta de la persona, si tiene.
create function private.aviso_recibo_listo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.avisar(new.restaurant_id, s.user_id, 'recibo_listo', 'Nómina',
      'Tu recibo de ' || private.semana_texto(new.week) || ' está listo para firmar.',
      '/' || r.slug || '/buzon', 'recibo:' || new.id, true)
  from public.staff s
  join public.restaurants r on r.id = s.restaurant_id
  where s.id = new.staff_id and s.restaurant_id = new.restaurant_id and s.user_id is not null;
  return null;
end;
$$;
create trigger week_payments_aviso_listo after insert on public.week_payments
  for each row execute function private.aviso_recibo_listo();

-- Recibo firmado: a cada dueño. week_payments_firmado_fijo (0013) ya impide volver a firmar.
create function private.aviso_recibo_firmado() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.avisar(new.restaurant_id, m.user_id, 'recibo_firmado', 'Nómina',
      s.name || ' firmó su recibo de ' || private.semana_texto(new.week) || '.',
      '/' || r.slug || '/finanzas?seccion=pagar', 'firma:' || new.id, true)
  from public.memberships m
  join public.restaurants r on r.id = m.restaurant_id
  join public.staff s on s.id = new.staff_id and s.restaurant_id = new.restaurant_id
  where m.restaurant_id = new.restaurant_id and m.role = 'dueno';
  return null;
end;
$$;
create trigger week_payments_aviso_firmado after update of signed_at on public.week_payments
  for each row when (old.signed_at is null and new.signed_at is not null)
  execute function private.aviso_recibo_firmado();

-- Marca registrada: solo campanita, a la persona. Hora en la zona del restaurante.
create function private.aviso_marca() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.avisar(new.restaurant_id, s.user_id, 'marca', 'Asistencia',
      case new.kind when 'entrada' then 'Entrada' else 'Salida' end || ' registrada '
        || to_char(new.at at time zone coalesce(r.settings->>'timezone', 'America/Mexico_City'), 'HH24:MI') || ' · '
        || case new.result when 'dentro' then 'En el restaurante'
                           when 'lejos' then 'Lejos del restaurante' || coalesce(' (' || new.distance_m || ' m)', '')
                           when 'sin_gps' then 'Sin GPS'
                           else 'con QR' end,
      '/' || r.slug || '/asistencia', 'marca:' || new.id, false)
  from public.staff s
  join public.restaurants r on r.id = s.restaurant_id
  where s.id = new.staff_id and s.restaurant_id = new.restaurant_id and s.user_id is not null;
  return null;
end;
$$;
create trigger attendance_marks_aviso after insert on public.attendance_marks
  for each row execute function private.aviso_marca();

-- Recordatorios segun el horario (decisiones 2, 3, 6, 8). Devuelve cuantos avisos creo.
-- p_ahora solo para probar con horas fijas; la tarea programada usa now().
create function private.recordatorios(p_ahora timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_d date;
  v_n integer;
  v_total integer := 0;
begin
  for r in
    select x.id, x.slug, coalesce(x.settings->>'timezone', 'America/Mexico_City') as tz,
      -- Un cierre mal escrito no debe tumbar la tarea: se usa 23:00.
      case when (x.settings->'asistencia'->>'cierre') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
           then (x.settings->'asistencia'->>'cierre')::time else time '23:00' end as cierre
    from public.restaurants x
    where 'asistencia' = any(x.modules)
  loop
    v_d := private.dia_laboral(p_ahora, r.tz);

    -- Entrada (10 min antes a 30 min despues, sin entrada) y salida (2 h despues, con entrada y sin salida).
    -- Turnos de hoy y de ayer: una salida despues de medianoche sigue siendo del dia del turno.
    -- Hora de salida menor que la de entrada = dia siguiente. Sin ends_at = cierre del restaurante.
    insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
    select r.id, t.user_id, k.tipo, 'Asistencia', k.cuerpo, '/' || r.slug || '/asistencia',
      k.tipo || ':' || t.staff_id || ':' || t.day, true
    from (
      select sh.staff_id, sh.day, sh.starts_at, s.user_id,
        (sh.day + sh.starts_at) at time zone r.tz as entra,
        (sh.day + (coalesce(sh.ends_at, r.cierre) < sh.starts_at)::int + coalesce(sh.ends_at, r.cierre)) at time zone r.tz as sale,
        exists (select 1 from public.attendance_marks m
                where m.staff_id = sh.staff_id and m.day = sh.day and m.kind = 'entrada') as con_entrada,
        exists (select 1 from public.attendance_marks m
                where m.staff_id = sh.staff_id and m.day = sh.day and m.kind = 'salida') as con_salida
      from public.shifts sh
      join public.staff s on s.id = sh.staff_id and s.restaurant_id = sh.restaurant_id
      join public.memberships mb on mb.user_id = s.user_id and mb.restaurant_id = s.restaurant_id
      where sh.restaurant_id = r.id and sh.day between v_d - 1 and v_d
        and s.active and mb.role in ('jefe', 'personal')
        and not exists (select 1 from public.attendance a
                        where a.staff_id = sh.staff_id and a.day = sh.day and a.source = 'manual')
    ) t
    cross join lateral (values
      ('entrada', 'Marca tu entrada: hoy entras a las ' || to_char(t.starts_at, 'HH24:MI') || '.',
        not t.con_entrada and p_ahora between t.entra - interval '10 minutes' and t.entra + interval '30 minutes'),
      ('salida', '¿Ya marcaste tu salida?',
        t.con_entrada and not t.con_salida and p_ahora between t.sale and t.sale + interval '2 hours')
    ) k (tipo, cuerpo, toca)
    where k.toca
    on conflict (user_id, clave) do nothing;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;

    -- Sin salida: desde las 06:00 (cambio de dia laboral), entrada de ayer sin salida. A la persona y a cada dueño.
    insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
    select r.id, k.user_id, k.tipo, 'Asistencia', k.cuerpo, k.url, k.clave, true
    from public.attendance_marks m
    join public.staff s on s.id = m.staff_id and s.restaurant_id = m.restaurant_id
    cross join lateral (
      select s.user_id, 'sin_salida' as tipo, 'No marcaste tu salida de ayer. Avísale a tu jefe.' as cuerpo,
        '/' || r.slug || '/asistencia' as url, 'sin_salida:' || s.id || ':' || m.day as clave
      where s.user_id is not null
      union all
      select o.user_id, 'sin_salida_equipo', s.name || ' no marcó su salida ayer.',
        '/' || r.slug || '/finanzas?seccion=asistencia', 'sin_salida_equipo:' || o.user_id || ':' || s.id || ':' || m.day
      from public.memberships o
      where o.restaurant_id = r.id and o.role = 'dueno'
    ) k
    where m.restaurant_id = r.id and m.day = v_d - 1 and m.kind = 'entrada'
      and not exists (select 1 from public.attendance_marks m2
                      where m2.staff_id = m.staff_id and m2.day = m.day and m2.kind = 'salida')
      and not exists (select 1 from public.attendance a
                      where a.staff_id = m.staff_id and a.day = m.day and a.source = 'manual')
    on conflict (user_id, clave) do nothing;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;
  return v_total;
end;
$$;

-- Llama a la funcion avisos si hay algo pendiente para el celular. Sin url o llave en Vault, no hace nada.
create function private.enviar_avisos() returns void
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
    body := '{}'::jsonb);
end;
$$;

revoke all on function private.semana_texto(date),
  private.avisar(uuid, uuid, text, text, text, text, text, boolean),
  private.aviso_recibo_listo(), private.aviso_recibo_firmado(), private.aviso_marca(),
  private.recordatorios(timestamptz), private.enviar_avisos()
  from public, anon, authenticated;

-- Tarea programada cada 5 min (idempotente: si ya existe, se reemplaza).
select cron.unschedule(j.jobid) from cron.job j where j.jobname = 'avisos';
select cron.schedule('avisos', '*/5 * * * *', $$ select private.recordatorios(); select private.enviar_avisos(); $$);
