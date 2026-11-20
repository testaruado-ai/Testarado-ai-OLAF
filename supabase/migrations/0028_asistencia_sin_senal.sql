-- 0028 asistencia sin señal (aprobada por Alex el 2026-11-19).
-- Una marca hecha sin señal se guarda en el celular (codigo del QR + hora del celular) y se manda despues.
-- marcar_asistencia_sin_senal la acepta solo si el codigo corresponde a la ventana de 2 min de esa hora (la anterior, solo en los primeros 30 s),
-- si tiene como maximo 30 minutos segun el reloj del servidor y si no es una salida temprana sin confirmar.
-- private.qr_codigo no cambia: solo se le pasa la ventana.

-- Nuevo resultado de marca: 'sin_senal' (la regla inline de 0015 se llama attendance_marks_result_check).
alter table public.attendance_marks drop constraint if exists attendance_marks_result_check;
alter table public.attendance_marks add constraint attendance_marks_result_check
  check (result in ('dentro', 'lejos', 'sin_gps', 'qr', 'sin_senal'));

-- Aviso de marca (cuerpo de 0017) con la etiqueta nueva. El trigger no se toca.
create or replace function private.aviso_marca() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.avisar(new.restaurant_id, s.user_id, 'marca', 'Asistencia',
      case new.kind when 'entrada' then 'Entrada' else 'Salida' end || ' registrada '
        || to_char(new.at at time zone coalesce(r.settings->>'timezone', 'America/Mexico_City'), 'HH24:MI') || ' · '
        || case new.result when 'dentro' then 'En el restaurante'
                           when 'lejos' then 'Lejos del restaurante' || coalesce(' (' || new.distance_m || ' m)', '')
                           when 'sin_gps' then 'Sin GPS'
                           when 'sin_senal' then 'enviada sin señal'
                           else 'con QR' end,
      '/' || r.slug || '/asistencia', 'marca:' || new.id, false)
  from public.staff s
  join public.restaurants r on r.id = s.restaurant_id
  where s.id = new.staff_id and s.restaurant_id = new.restaurant_id and s.user_id is not null;
  return null;
end;
$$;

-- Marca hecha sin señal y enviada despues. p_at es la hora del celular; p_codigo, el codigo del QR que se escaneo.
-- Entrada si ese dia laboral no hay entrada; salida si ya hay entrada y no salida. Misma regla de puntos que marcar_asistencia.
-- Misma marca = cualquier marca de la persona con at a menos de 150 s de p_at (la app pudo guardarla en linea y reintentarla por un corte): se regresa esa fila, sin insertar.
-- Orden: persona, codigo contra la hora, misma marca, rango de 30 min, dia/entrada o salida, insert.
create or replace function public.marcar_asistencia_sin_senal(
  p_restaurant uuid, p_codigo text, p_at timestamptz, p_confirmada boolean default false)
returns table (kind text, at timestamptz, day date, result text, distance_m integer, points numeric)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_staff uuid := private.persona_asistencia(p_restaurant);
  v_settings jsonb;
  v_cfg jsonb;
  v_day date;
  v_kind text;
  v_codigo text := lower(btrim(coalesce(p_codigo, '')));
  v_epoch bigint;
  v_ventana bigint;
  v_entrada timestamptz;
  v_salida timestamptz;
  v_horas numeric;
  v_points numeric := 1;
  v_mark public.attendance_marks.id%type;
begin
  if v_staff is null then
    raise exception 'No tienes asistencia en este restaurante';
  end if;
  if p_at is null then
    raise exception 'Esa marca tiene más de 30 minutos. Avísale a tu jefe.';
  end if;

  -- Ventana de 2 min de la hora de la marca; la anterior solo en los primeros 30 s de esa ventana (como pase_qr, pero con p_at).
  v_epoch := floor(extract(epoch from p_at))::bigint;
  v_ventana := floor(extract(epoch from p_at) / 120)::bigint;
  if v_codigo <> private.qr_codigo(p_restaurant, v_ventana)
     and not (v_epoch % 120 < 30 and v_codigo = private.qr_codigo(p_restaurant, v_ventana - 1)) then
    raise exception 'Ese QR no corresponde a la hora de la marca.';
  end if;

  -- Misma marca ya guardada (a menos de 150 s, cualquier tipo): regresa esa fila. Solo mira marcas de la propia persona.
  select m.id into v_mark from public.attendance_marks m
  where m.staff_id = v_staff and abs(extract(epoch from m.at - p_at)) <= 150
  order by abs(extract(epoch from m.at - p_at)) limit 1;
  if v_mark is not null then
    return query
    select m.kind, m.at, m.day, m.result, m.distance_m, a.points
    from public.attendance_marks m
    join public.attendance a on a.staff_id = m.staff_id and a.day = m.day
    where m.id = v_mark;
    return;
  end if;

  if now() - p_at > interval '30 minutes' or p_at > now() + interval '1 minute' then
    raise exception 'Esa marca tiene más de 30 minutos. Avísale a tu jefe.';
  end if;

  select r.settings into v_settings from public.restaurants r where r.id = p_restaurant;
  v_day := private.dia_laboral(p_at, coalesce(v_settings->>'timezone', 'America/Mexico_City'));
  v_cfg := coalesce(v_settings->'asistencia', '{}'::jsonb);

  select max(m.at) filter (where m.kind = 'entrada'), max(m.at) filter (where m.kind = 'salida')
  into v_entrada, v_salida
  from public.attendance_marks m where m.staff_id = v_staff and m.day = v_day;
  if v_entrada is not null and v_salida is not null then
    raise exception 'Ya marcaste tu entrada y tu salida';
  end if;
  v_kind := case when v_entrada is null then 'entrada' else 'salida' end;

  -- Salida con entrada: completo_h o mas = 1, medio_h o mas = 0.5, menos = 0. Sin confirmar, 0 puntos es salida temprana: se rechaza.
  if v_kind = 'salida' then
    v_horas := extract(epoch from p_at - v_entrada) / 3600;
    v_points := case when v_horas >= coalesce((v_cfg->>'completo_h')::numeric, 6) then 1
                     when v_horas >= coalesce((v_cfg->>'medio_h')::numeric, 3) then 0.5
                     else 0 end;
    if v_points = 0 and not coalesce(p_confirmada, false) then
      raise exception 'Salida antes de tiempo: márcala otra vez con señal.';
    end if;
  end if;

  -- El unique (staff_id, day, kind) tambien cubre dos envios al mismo tiempo.
  insert into public.attendance_marks (restaurant_id, staff_id, day, kind, at, method, distance_m, accuracy_m, result)
  values (p_restaurant, v_staff, v_day, v_kind, p_at, 'qr', null, null, 'sin_senal')
  on conflict (staff_id, day, kind) do nothing;
  if not found then
    -- Carrera: otro envio de la misma marca gano; si lo es, se regresa.
    select m.id into v_mark from public.attendance_marks m
    where m.staff_id = v_staff and abs(extract(epoch from m.at - p_at)) <= 150
    order by abs(extract(epoch from m.at - p_at)) limit 1;
    if v_mark is not null then
      return query
      select m.kind, m.at, m.day, m.result, m.distance_m, a.points
      from public.attendance_marks m
      join public.attendance a on a.staff_id = m.staff_id and a.day = m.day
      where m.id = v_mark;
      return;
    end if;
    raise exception 'Ya marcaste tu % hoy', v_kind;
  end if;

  -- Lo manual gana: solo se escribe si no hay fila o si la fila ya era de marcas.
  insert into public.attendance as a (restaurant_id, staff_id, day, points, source)
  values (p_restaurant, v_staff, v_day, v_points, 'marcas')
  on conflict (staff_id, day) do update set points = excluded.points where a.source = 'marcas';

  return query
  select m.kind, m.at, m.day, m.result, m.distance_m, a.points
  from public.attendance_marks m
  join public.attendance a on a.staff_id = m.staff_id and a.day = m.day
  where m.staff_id = v_staff and m.day = v_day and m.kind = v_kind;
end;
$$;
revoke all on function public.marcar_asistencia_sin_senal(uuid, text, timestamptz, boolean) from public, anon;
grant execute on function public.marcar_asistencia_sin_senal(uuid, text, timestamptz, boolean) to authenticated;
