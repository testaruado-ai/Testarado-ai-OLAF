-- 0027 asistencia solo con QR (aprobada por Alex el 2026-11-19).
-- 1. El codigo del QR cambia cada 2 minutos (ventana = floor(epoch / 120)); el anterior sirve 30 s mas. private.qr_codigo no cambia: solo se le pasa la ventana.
-- 2. marcar_asistencia exige el pase del QR: sin pase, error. Siempre method 'qr' y result 'qr', sin distancia ni precision (misma firma).
-- 3. Pantalla del QR: tambien un jefe puede crear el permiso (crear_pantalla_qr y private.pantalla_qr: dueno o jefe).
-- 4. Recordatorios: entrada desde 5 min antes hasta 30 min despues; salida desde 5 min antes hasta 2 h despues, con texto de QR.
-- Las marcas viejas con GPS (dentro/lejos/sin_gps) se siguen guardando y mostrando igual.

-- Pantalla del QR (dueño): codigo de la ventana de 2 minutos y cuando cambia.
create or replace function public.qr_asistencia(p_restaurant uuid) returns table (codigo text, vence timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_ventana bigint := floor(extract(epoch from now()) / 120)::bigint;
begin
  if not private.has_role(p_restaurant, array['dueno']) then
    raise exception 'Solo el dueño muestra el código';
  end if;
  return query select private.qr_codigo(p_restaurant, v_ventana), to_timestamp((v_ventana + 1) * 120);
end;
$$;
revoke all on function public.qr_asistencia(uuid) from public, anon;
grant execute on function public.qr_asistencia(uuid) to authenticated;

-- La pantalla (sin sesion) pide el codigo de la ventana actual con su permiso. Permiso cerrado o falso: error.
create or replace function public.qr_de_pantalla(p_token text) returns table (codigo text, vence timestamptz, zona text)
language plpgsql security definer set search_path = '' as $$
declare
  v_rid uuid := private.pantalla_qr(p_token);
  v_ventana bigint := floor(extract(epoch from now()) / 120)::bigint;
begin
  if v_rid is null then
    raise exception 'Pantalla no válida';
  end if;
  return query
    select private.qr_codigo(v_rid, v_ventana), to_timestamp((v_ventana + 1) * 120),
           coalesce(r.settings->>'timezone', 'America/Mexico_City')
    from public.restaurants r where r.id = v_rid;
end;
$$;
revoke all on function public.qr_de_pantalla(text) from public;
grant execute on function public.qr_de_pantalla(text) to anon, authenticated;

-- Escanear el QR (aun sin sesion): el codigo de la ventana actual sirve; el de la anterior, solo en los primeros 30 s. Da un pase de 10 minutos. Si no, null.
create or replace function public.pase_qr(p_slug text, p_codigo text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_rid uuid;
  v_epoch bigint := floor(extract(epoch from now()))::bigint;
  v_ventana bigint := floor(extract(epoch from now()) / 120)::bigint;
  v_exp bigint := floor(extract(epoch from now()))::bigint + 600;
  v_codigo text := lower(btrim(coalesce(p_codigo, '')));
  v_secret text;
begin
  select r.id into v_rid from public.restaurants r where r.slug = p_slug;
  if v_rid is null then
    return null;
  end if;
  if v_codigo <> private.qr_codigo(v_rid, v_ventana)
     and not (v_epoch % 120 < 30 and v_codigo = private.qr_codigo(v_rid, v_ventana - 1)) then
    return null;
  end if;
  select q.secret into v_secret from private.qr_secrets q where q.restaurant_id = v_rid;
  return v_rid::text || '.' || v_exp::text || '.'
    || encode(extensions.hmac(v_rid::text || '.' || v_exp::text, v_secret, 'sha256'), 'hex');
end;
$$;
revoke all on function public.pase_qr(text, text) from public;
grant execute on function public.pase_qr(text, text) to anon, authenticated;

-- Marcar entrada o salida: solo con pase del QR. Devuelve la marca con los puntos que quedaron en attendance ese dia.
-- p_lat, p_lng y p_accuracy se quedan en la firma (la app vieja puede mandarlos) pero ya no se usan.
create or replace function public.marcar_asistencia(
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
  if not private.pase_valido(p_pase, p_restaurant) then
    raise exception 'Escanea el QR de la entrada para marcar';
  end if;

  select r.settings into v_settings from public.restaurants r where r.id = p_restaurant;
  v_day := private.dia_laboral(v_now, coalesce(v_settings->>'timezone', 'America/Mexico_City'));
  v_cfg := coalesce(v_settings->'asistencia', '{}'::jsonb);

  -- Una entrada y una salida por dia laboral (el unique tambien cubre dos toques al mismo tiempo).
  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, distance_m, accuracy_m, result)
  values (p_restaurant, v_staff, v_day, p_kind, v_now, 'qr', null, null, 'qr')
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

-- Dueño o jefe: crea el permiso de pantalla y lo regresa (una sola vez).
create or replace function public.crear_pantalla_qr(p_restaurant uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if not private.has_role(p_restaurant, array['dueno', 'jefe']) then
    raise exception 'Solo el dueño o un jefe muestran el código';
  end if;
  insert into private.pantallas_qr (restaurant_id, token_hash, creada_por)
  values (p_restaurant, extensions.digest(v_token, 'sha256'), (select auth.uid()));
  return v_token;
end;
$$;
revoke all on function public.crear_pantalla_qr(uuid) from public, anon;
grant execute on function public.crear_pantalla_qr(uuid) to authenticated;

-- Restaurante de un permiso abierto, o null. Deja de servir si quien lo creo ya no es dueño ni jefe de ese restaurante.
create or replace function private.pantalla_qr(p_token text) returns uuid
language sql stable set search_path = '' as $$
  select p.restaurant_id from private.pantallas_qr p
  where coalesce(p_token, '') ~ '^[0-9a-f]{48}$'
    and p.token_hash = extensions.digest(p_token, 'sha256')
    and p.cerrada_at is null
    and exists (
      select 1 from public.memberships m
      where m.user_id = p.creada_por and m.restaurant_id = p.restaurant_id and m.role in ('dueno', 'jefe')
    );
$$;
revoke all on function private.pantalla_qr(text) from public, anon, authenticated;

-- Recordatorios segun el horario. Devuelve cuantos avisos creo.
-- p_ahora solo para probar con horas fijas; la tarea programada usa now().
create or replace function private.recordatorios(p_ahora timestamptz default now()) returns integer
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

    -- Entrada (5 min antes a 30 min despues, sin entrada) y salida (5 min antes a 2 h despues, con entrada y sin salida).
    -- Turnos de hoy y de ayer: una salida despues de medianoche sigue siendo del dia del turno.
    -- Hora de salida menor que la de entrada = dia siguiente. Sin ends_at = cierre del restaurante.
    insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
    select r.id, t.user_id, k.tipo, 'Asistencia', k.cuerpo, '/' || r.slug || '/asistencia',
      k.tipo || ':' || t.staff_id || ':' || t.day, true
    from (
      select sh.staff_id, sh.day, sh.starts_at, sh.ends_at, s.user_id,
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
      ('entrada', 'Marca tu entrada: hoy entras a las ' || to_char(t.starts_at, 'HH24:MI') || '. Escanea el QR de la entrada.',
        not t.con_entrada and p_ahora between t.entra - interval '5 minutes' and t.entra + interval '30 minutes'),
      ('salida',
        case when t.ends_at is not null
             then 'Tu salida es a las ' || to_char(t.ends_at, 'HH24:MI') || '. Al salir, escanea el QR de la entrada.'
             else 'Al salir, escanea el QR de la entrada.' end,
        t.con_entrada and not t.con_salida and p_ahora between t.sale - interval '5 minutes' and t.sale + interval '2 hours')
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
revoke all on function private.recordatorios(timestamptz) from public, anon, authenticated;
