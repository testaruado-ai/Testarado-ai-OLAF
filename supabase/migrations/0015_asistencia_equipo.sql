-- 0015 asistencia del equipo (aprobada por Alex el 2026-11-16).
-- 1. Jefe y personal marcan entrada y salida desde su cuenta: por GPS (distancia al restaurante) o con el QR de la pantalla.
-- 2. La marca llena attendance del dia laboral (corta a las 06:00 hora local). Lo que el dueño puso a mano nunca se pisa.
-- 3. Nunca se guarda la ubicacion de la persona: solo la distancia y la precision.
-- Ajustes opcionales en restaurants.settings->'asistencia': lat, lng, radio_m (100), completo_h (6), medio_h (3).
-- GPS: precision de mas de 500 m = 'sin_gps'; si no, 'dentro' si distancia - min(precision, radio) <= radio.

create table public.attendance_marks (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  day date not null,  -- dia laboral
  kind text not null check (kind in ('entrada', 'salida')),
  at timestamptz not null default now(),
  method text not null check (method in ('gps', 'qr')),
  distance_m integer,
  accuracy_m integer,
  result text not null check (result in ('dentro', 'lejos', 'sin_gps', 'qr')),
  unique (staff_id, day, kind),
  foreign key (staff_id, restaurant_id) references public.staff(id, restaurant_id) on delete cascade
);
create index on public.attendance_marks (restaurant_id, day);
create index on public.attendance_marks (staff_id, restaurant_id);

-- Mismo endurecimiento que las demás tablas (0002, 0012, 0014). Solo lectura: se escribe por marcar_asistencia.
revoke all on public.attendance_marks from anon, authenticated;
grant select on public.attendance_marks to authenticated;

alter table public.attendance_marks enable row level security;

create policy attendance_marks_select on public.attendance_marks for select to authenticated
  using (private.has_role(restaurant_id, array['dueno']) or staff_id in (select private.my_staff_ids()));

-- De donde salio cada asistencia. Las filas que ya hay son del dueño.
alter table public.attendance add column source text not null default 'manual' check (source in ('manual', 'marcas'));

-- Dia laboral: lo que pasa antes de las 06:00 hora local cuenta para el dia anterior.
create function private.dia_laboral(ts timestamptz, tz text) returns date
language sql stable set search_path = '' as $$
  select ((ts at time zone tz) - interval '6 hours')::date;
$$;

-- Staff de quien llama, si puede marcar en ese restaurante (jefe o personal, activo). El dueño no marca.
create function private.persona_asistencia(rid uuid) returns uuid
language sql stable set search_path = '' as $$
  select s.id
  from public.staff s
  join public.memberships m on m.user_id = s.user_id and m.restaurant_id = s.restaurant_id
  where s.user_id = (select auth.uid()) and s.restaurant_id = rid and s.active and m.role in ('jefe', 'personal');
$$;

-- Secreto por restaurante para el QR y los pases. Nadie lo lee fuera de estas funciones.
create table private.qr_secrets (
  restaurant_id uuid primary key references public.restaurants(id) on delete cascade,
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex')
);
revoke all on private.qr_secrets from public, anon, authenticated;
alter table private.qr_secrets enable row level security;

-- Codigo QR de un minuto (minuto = floor(epoch / 60)). Crea el secreto si falta.
create function private.qr_codigo(rid uuid, minuto bigint) returns text
language plpgsql set search_path = '' as $$
declare
  v_secret text;
begin
  insert into private.qr_secrets (restaurant_id) values (rid) on conflict do nothing;
  select q.secret into v_secret from private.qr_secrets q where q.restaurant_id = rid;
  return left(encode(extensions.hmac(rid::text || ':' || minuto::text, v_secret, 'sha256'), 'hex'), 12);
end;
$$;

-- Pase '<rid>.<exp_epoch>.<firma>': valido si es de ese restaurante, no ha vencido y la firma cuadra.
create function private.pase_valido(p_pase text, rid uuid) returns boolean
language plpgsql stable set search_path = '' as $$
declare
  v_partes text[] := string_to_array(coalesce(p_pase, ''), '.');
  v_secret text;
begin
  if array_length(v_partes, 1) is distinct from 3 or v_partes[1] <> rid::text or v_partes[2] !~ '^[0-9]{1,12}$' then
    return false;
  end if;
  if v_partes[2]::bigint <= extract(epoch from now()) then
    return false;
  end if;
  select q.secret into v_secret from private.qr_secrets q where q.restaurant_id = rid;
  return v_secret is not null
    and v_partes[3] = encode(extensions.hmac(v_partes[1] || '.' || v_partes[2], v_secret, 'sha256'), 'hex');
end;
$$;

revoke all on function private.dia_laboral(timestamptz, text), private.persona_asistencia(uuid),
  private.qr_codigo(uuid, bigint), private.pase_valido(text, uuid) from public, anon, authenticated;

-- Pantalla del QR (dueño o jefe): codigo del minuto actual y cuando cambia.
create function public.qr_asistencia(p_restaurant uuid) returns table (codigo text, vence timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_min bigint := floor(extract(epoch from now()) / 60)::bigint;
begin
  if not private.has_role(p_restaurant, array['dueno', 'jefe']) then
    raise exception 'Solo el dueño o el jefe muestran el código';
  end if;
  return query select private.qr_codigo(p_restaurant, v_min), to_timestamp((v_min + 1) * 60);
end;
$$;
revoke all on function public.qr_asistencia(uuid) from public, anon;
grant execute on function public.qr_asistencia(uuid) to authenticated;

-- Escanear el QR (aun sin sesion): si el codigo es del minuto actual o el anterior, da un pase de 10 minutos. Si no, null.
create function public.pase_qr(p_slug text, p_codigo text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_rid uuid;
  v_min bigint := floor(extract(epoch from now()) / 60)::bigint;
  v_exp bigint := floor(extract(epoch from now()))::bigint + 600;
  v_codigo text := lower(btrim(coalesce(p_codigo, '')));
  v_secret text;
begin
  select r.id into v_rid from public.restaurants r where r.slug = p_slug;
  if v_rid is null then
    return null;
  end if;
  if v_codigo not in (private.qr_codigo(v_rid, v_min), private.qr_codigo(v_rid, v_min - 1)) then
    return null;
  end if;
  select q.secret into v_secret from private.qr_secrets q where q.restaurant_id = v_rid;
  return v_rid::text || '.' || v_exp::text || '.'
    || encode(extensions.hmac(v_rid::text || '.' || v_exp::text, v_secret, 'sha256'), 'hex');
end;
$$;
revoke all on function public.pase_qr(text, text) from public;
grant execute on function public.pase_qr(text, text) to anon, authenticated;

-- Marcar entrada o salida. Devuelve la marca con los puntos que quedaron en attendance ese dia.
create function public.marcar_asistencia(
  p_restaurant uuid, p_kind text,
  p_lat double precision default null, p_lng double precision default null,
  p_accuracy double precision default null, p_pase text default null)
returns table (kind text, at timestamptz, day date, result text, distance_m integer, points numeric)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_staff uuid := private.persona_asistencia(p_restaurant);
  v_settings jsonb;
  v_cfg jsonb;
  v_day date;
  v_now timestamptz := now();
  v_method text := 'gps';
  v_result text := 'sin_gps';
  v_dist integer;
  v_acc integer;
  v_lat double precision;
  v_lng double precision;
  v_radio double precision;
  v_entrada timestamptz;
  v_horas numeric;
  v_points numeric := 1;
begin
  if v_staff is null then
    raise exception 'No tienes asistencia en este restaurante';
  end if;
  if p_kind is null or p_kind not in ('entrada', 'salida') then
    raise exception 'Marca no válida';
  end if;

  select r.settings into v_settings from public.restaurants r where r.id = p_restaurant;
  v_day := private.dia_laboral(v_now, coalesce(v_settings->>'timezone', 'America/Mexico_City'));
  v_cfg := coalesce(v_settings->'asistencia', '{}'::jsonb);

  if private.pase_valido(p_pase, p_restaurant) then
    v_method := 'qr';
    v_result := 'qr';
  elsif v_cfg->>'lat' is not null and v_cfg->>'lng' is not null
        and p_lat between -90 and 90 and p_lng between -180 and 180 then  -- tambien descarta NaN e infinito
    v_lat := (v_cfg->>'lat')::double precision;
    v_lng := (v_cfg->>'lng')::double precision;
    -- Haversine, radio de la Tierra 6371000 m.
    v_dist := round(2 * 6371000 * asin(least(1, sqrt(
      sin(radians(p_lat - v_lat) / 2) ^ 2
      + cos(radians(v_lat)) * cos(radians(p_lat)) * sin(radians(p_lng - v_lng) / 2) ^ 2))))::integer;
    v_acc := round(least(greatest(p_accuracy, 0), 1000000))::integer;  -- tope para que quepa en integer (tambien NaN)
    v_radio := coalesce((v_cfg->>'radio_m')::double precision, 100);
    -- Precision de mas de 500 m no es confiable. La precision descuenta como mucho un radio.
    v_result := case when p_accuracy > 500 then 'sin_gps'
                     when v_dist - least(coalesce(p_accuracy, 0), v_radio) <= v_radio then 'dentro'
                     else 'lejos' end;
  end if;

  -- Una entrada y una salida por dia laboral (el unique tambien cubre dos toques al mismo tiempo).
  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, distance_m, accuracy_m, result)
  values (p_restaurant, v_staff, v_day, p_kind, v_now, v_method, v_dist, v_acc, v_result)
  on conflict (staff_id, day, kind) do nothing;
  if not found then
    raise exception 'Ya marcaste tu % hoy', p_kind;
  end if;

  -- Salida con entrada: completo_h o mas = 1, medio_h o mas = 0.5, menos = 0. Entrada, o salida sin entrada: 1.
  if p_kind = 'salida' then
    select m.at into v_entrada from public.attendance_marks m
    where m.staff_id = v_staff and m.day = v_day and m.kind = 'entrada';
    if v_entrada is not null then
      v_horas := extract(epoch from v_now - v_entrada) / 3600;
      v_points := case when v_horas >= coalesce((v_cfg->>'completo_h')::numeric, 6) then 1
                       when v_horas >= coalesce((v_cfg->>'medio_h')::numeric, 3) then 0.5
                       else 0 end;
    end if;
  end if;

  -- Lo manual gana: solo se escribe si no hay fila o si la fila ya era de marcas.
  insert into public.attendance as a (restaurant_id, staff_id, day, points, source)
  values (p_restaurant, v_staff, v_day, v_points, 'marcas')
  on conflict (staff_id, day) do update set points = excluded.points where a.source = 'marcas';

  return query
  select m.kind, m.at, m.day, m.result, m.distance_m, a.points
  from public.attendance_marks m
  join public.attendance a on a.staff_id = m.staff_id and a.day = m.day
  where m.staff_id = v_staff and m.day = v_day and m.kind = p_kind;
end;
$$;
revoke all on function public.marcar_asistencia(uuid, text, double precision, double precision, double precision, text) from public, anon;
grant execute on function public.marcar_asistencia(uuid, text, double precision, double precision, double precision, text) to authenticated;

-- Pantalla de la persona: hoy, su turno de hoy, sus marcas de la semana y la semana (lun..dom) con puntos y turnos.
-- null si la cuenta no tiene asistencia en ese restaurante.
create function public.mi_asistencia(p_restaurant uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with yo as (
    select p.staff_id, p.hoy, p.hoy - (extract(isodow from p.hoy)::int - 1) as lunes
    from (
      select private.persona_asistencia(p_restaurant) as staff_id,
        private.dia_laboral(now(), coalesce(r.settings->>'timezone', 'America/Mexico_City')) as hoy
      from public.restaurants r where r.id = p_restaurant
    ) p
    where p.staff_id is not null
  )
  select jsonb_build_object(
    'hoy', yo.hoy,
    'turno', (
      select jsonb_build_object('starts_at', t.starts_at, 'ends_at', t.ends_at)
      from public.shifts t
      where t.staff_id = yo.staff_id and t.restaurant_id = p_restaurant and t.day = yo.hoy),
    'marcas', coalesce((
      select jsonb_agg(jsonb_build_object('day', m.day, 'kind', m.kind, 'at', m.at, 'result', m.result, 'method', m.method) order by m.at)
      from public.attendance_marks m
      where m.staff_id = yo.staff_id and m.restaurant_id = p_restaurant and m.day between yo.lunes and yo.lunes + 6), '[]'::jsonb),
    'semana', (
      select jsonb_agg(jsonb_build_object('day', d.day, 'points', a.points, 'turno', t.id is not null) order by d.day)
      from (select yo.lunes + g as day from generate_series(0, 6) g) d
      left join public.attendance a on a.staff_id = yo.staff_id and a.restaurant_id = p_restaurant and a.day = d.day
      left join public.shifts t on t.staff_id = yo.staff_id and t.restaurant_id = p_restaurant and t.day = d.day))
  from yo;
$$;
revoke all on function public.mi_asistencia(uuid) from public, anon;
grant execute on function public.mi_asistencia(uuid) to authenticated;

-- Datos (idempotente): modulo asistencia en Olaf.
update public.restaurants set modules = array_append(modules, 'asistencia')
where slug = 'olaf' and not ('asistencia' = any(modules));
