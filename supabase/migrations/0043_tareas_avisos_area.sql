-- 0043 avisos de Tareas con área y día (aprobada por Alex el 2026-11-23).
-- private.recordatorios_tareas igual que 0031, salvo la url:
-- - tarea_al_area abre el área de la tarea (?area=);
-- - resumen_tareas abre ayer (?dia=) en la primera área con pendientes.
-- La tarea programada tareas no cambia.

create or replace function private.recordatorios_tareas(p_ahora timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_hoy date;
  v_ayer date;
  v_n integer;
  v_total integer := 0;
begin
  for r in
    select x.id, x.slug, coalesce(x.settings->>'timezone', 'America/Mexico_City') as tz
    from public.restaurants x
    where 'tareas' = any(x.modules)
  loop
    v_hoy := private.dia_laboral(p_ahora, r.tz);

    -- Extras de hoy, sin hacer, que pasaron al area: un aviso a sus cabezas (sin la persona misma) o, si no queda ninguna,
    -- a los dueños. aviso_area_at y la clave hacen que no se repita.
    with nuevas as (
      update public.task_extras e set aviso_area_at = p_ahora
      from public.staff s
      where e.restaurant_id = r.id and e.day = v_hoy and e.done_at is null and e.aviso_area_at is null
        and s.id = e.staff_id and private.extra_al_area(e.staff_id, e.day, r.tz, p_ahora)
      returning e.id, e.staff_id, e.area, e.texto, s.name, s.user_id
    )
    insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
    select r.id, d.user_id, 'tarea_al_area', 'Tareas · ' || initcap(nv.area),
      nv.name || ' no está; su tarea pasó al área: ' || nv.texto, '/' || r.slug || '/tareas?area=' || nv.area,
      'tarea_al_area:' || nv.id || ':' || nv.staff_id, true
    from nuevas nv
    cross join lateral (
      select c.user_id from private.cabezas(r.id, nv.area) c where c.user_id is distinct from nv.user_id
      union all
      select m.user_id from public.memberships m
      where m.restaurant_id = r.id and m.role = 'dueno'
        and not exists (select 1 from private.cabezas(r.id, nv.area) c where c.user_id is distinct from nv.user_id)
    ) d
    on conflict (user_id, clave) do nothing;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;

    -- Resumen desde las 10:00, del dia anterior: solo areas donde alguien tenia turno y quedo algo sin hacer
    -- (tareas del machote sin marca y extras sin hacer). Uno por persona: el dueño ve todas sus areas, la cabeza la suya.
    if (p_ahora at time zone r.tz)::time >= time '10:00' then
      v_ayer := v_hoy - 1;
      insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
      select r.id, d.user_id, 'resumen_tareas', 'Tareas de ayer',
        string_agg(initcap(a.area) || ': ' || a.n || ' sin hacer', ' · '
                   order by array_position(array['sala', 'cocina', 'barra', 'loza'], a.area)),
        -- Abre ayer, en la primera área con pendientes (mismo orden que el texto).
        '/' || r.slug || '/tareas?area=' || (array_agg(a.area order by array_position(array['sala', 'cocina', 'barra', 'loza'], a.area)))[1]
          || '&dia=' || v_ayer,
        'resumen_tareas:' || r.id || ':' || v_ayer, true
      from (
        select g.area,
          (select count(*) from public.task_templates t
           where t.restaurant_id = r.id and t.area = g.area
             and t.created_at < (v_hoy + time '06:00') at time zone r.tz
             and (t.activa or t.desactivada_at >= (v_hoy + time '06:00') at time zone r.tz)  -- quitada despues de ayer
             and not exists (select 1 from public.task_checks c where c.template_id = t.id and c.day = v_ayer))
          + (select count(*) from public.task_extras e
             where e.restaurant_id = r.id and e.area = g.area and e.day = v_ayer and e.done_at is null) as n
        from (
          select distinct s.area
          from public.shifts sh
          join public.staff s on s.id = sh.staff_id and s.restaurant_id = sh.restaurant_id
          where sh.restaurant_id = r.id and sh.day = v_ayer and s.area in ('sala', 'cocina', 'barra', 'loza')
        ) g
      ) a
      cross join lateral (
        select m.user_id from public.memberships m where m.restaurant_id = r.id and m.role = 'dueno'
        union
        select c.user_id from private.cabezas(r.id, a.area) c
      ) d
      where a.n > 0
      group by d.user_id
      on conflict (user_id, clave) do nothing;
      get diagnostics v_n = row_count;
      v_total := v_total + v_n;
    end if;
  end loop;
  return v_total;
end;
$$;
revoke all on function private.recordatorios_tareas(timestamptz) from public, anon, authenticated;
