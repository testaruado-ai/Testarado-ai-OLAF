-- Cierre por día y Soporte fuera del asistente.
-- 1. private.cierre_dia: hora de cierre del día (settings.asistencia.cierres por isodow, si no asistencia.cierre, si no 23:00).
--    00:00–05:59 = después de medianoche del mismo día laboral.
-- 2. private.recordatorios: la salida de los turnos "Cierre" usa el cierre de ese día.
-- 3. private.recordatorios_resumen: día laboral (06:00), aviso 30 min después del cierre del día, sin cuentas en settings.sin_asistente.
-- 4. resumen_bot.texto guarda el JSON del resumen con frases: hasta 2000 caracteres.
-- 5. Datos de Olaf: cierres reales y Soporte Testarudo en sin_asistente. pg_cron no cambia.

create function private.cierre_dia(p_settings jsonb, p_dia date) returns time
language sql immutable set search_path = '' as $$
  select case
    when p_settings->'asistencia'->'cierres'->>extract(isodow from p_dia)::int::text ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      then (p_settings->'asistencia'->'cierres'->>extract(isodow from p_dia)::int::text)::time
    when p_settings->'asistencia'->>'cierre' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      then (p_settings->'asistencia'->>'cierre')::time
    else time '23:00' end
$$;
revoke all on function private.cierre_dia(jsonb, date) from public, anon, authenticated;

create or replace function private.recordatorios(p_ahora timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_d date;
  v_n integer;
  v_total integer := 0;
begin
  for r in
    -- El cierre sale por día de turno con private.cierre_dia (mal escrito = 23:00, no tumba la tarea).
    select x.id, x.slug, x.settings, coalesce(x.settings->>'timezone', 'America/Mexico_City') as tz
    from public.restaurants x
    where 'asistencia' = any(x.modules)
  loop
    v_d := private.dia_laboral(p_ahora, r.tz);

    -- Entrada (5 min antes a 30 min despues, sin entrada) y salida (5 min antes a 2 h despues, con entrada y sin salida).
    -- Turnos de hoy y de ayer: una salida despues de medianoche sigue siendo del dia del turno.
    -- Hora de salida menor que la de entrada = dia siguiente. Sin ends_at = cierre del restaurante ese día.
    insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
    select r.id, t.user_id, k.tipo, 'Asistencia', k.cuerpo, '/' || r.slug || '/asistencia',
      k.tipo || ':' || t.staff_id || ':' || t.day, true
    from (
      select sh.staff_id, sh.day, sh.starts_at, sh.ends_at, s.user_id,
        (sh.day + sh.starts_at) at time zone r.tz as entra,
        (sh.day + (coalesce(sh.ends_at, private.cierre_dia(r.settings, sh.day)) < sh.starts_at)::int
          + coalesce(sh.ends_at, private.cierre_dia(r.settings, sh.day))) at time zone r.tz as sale,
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

create or replace function private.recordatorios_resumen(p_ahora timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_d date;
  v_hora time;
  v_aviso timestamptz;
  v_n integer;
  v_total integer := 0;
begin
  for r in
    select x.id, x.slug, x.settings, coalesce(x.settings->>'timezone', 'America/Mexico_City') as tz
    from public.restaurants x
    where 'actividad' = any(x.modules)
  loop
    -- Día laboral (corta a las 06:00): el jueves que cierra a medianoche sigue siendo jueves a las 00:30.
    v_d := private.dia_laboral(p_ahora, r.tz);
    -- closed_weekdays usa isodow (1 = lunes).
    continue when extract(isodow from v_d)::int in
      (select (jsonb_array_elements_text(coalesce(r.settings->'closed_weekdays', '[]'::jsonb)))::int);
    -- resumen_hora válida manda; si no, cierre del día + 30 min. 00:00–05:59 = después de medianoche.
    v_hora := case when r.settings->>'resumen_hora' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then (r.settings->>'resumen_hora')::time
                   else private.cierre_dia(r.settings, v_d) + interval '30 minutes' end;
    -- (cierre 23:30 + 30 min = 00:00 del día siguiente: también cuenta como después de medianoche)
    v_aviso := least(
      ((v_d + (v_hora < time '06:00')::int) + v_hora) at time zone r.tz,
      ((v_d + 1) + time '05:55') at time zone r.tz);
    continue when p_ahora < v_aviso;

    insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
    select r.id, m.user_id, 'resumen_dia', 'Resumen del día',
      coalesce(nullif(split_part(btrim(coalesce(m.display_name, '')), ' ', 1), ''), 'Hola') || ', ya está tu resumen de hoy.',
      '/' || r.slug || '/actividad?dia=' || v_d,
      'resumen:' || r.id || ':' || v_d, true
    from public.memberships m
    where m.restaurant_id = r.id and m.role = 'dueno'
      and not (coalesce(r.settings->'sin_asistente', '[]'::jsonb) ? m.user_id::text)
    on conflict (user_id, clave) do nothing;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;
  return v_total;
end;
$$;
revoke all on function private.recordatorios_resumen(timestamptz) from public, anon, authenticated;

alter table public.resumen_bot drop constraint resumen_bot_texto_check;
alter table public.resumen_bot add constraint resumen_bot_texto_check check (char_length(texto) between 1 and 2000);

-- Olaf: mar–mié 23:00, jue–sáb medianoche, dom 19:00 (lunes cerrado). Soporte Testarudo sin asistente.
update public.restaurants
   set settings = jsonb_set(settings, '{asistencia,cierres}',
         '{"2":"23:00","3":"23:00","4":"00:00","5":"00:00","6":"00:00","7":"19:00"}'::jsonb, true)
       || '{"sin_asistente":["b3d098ba-9834-4db3-9f80-a6d08320a583"]}'::jsonb
 where slug = 'olaf';
