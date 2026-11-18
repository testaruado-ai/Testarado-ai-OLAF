-- 0025 ajustes de Tareas (revision final de 0024; se aplica solo con el OK de Alex).
-- 1. mi_persona_tareas: la persona y el area de quien llama. La pagina leia staff directo y solo el dueño lo ve (RLS),
--    asi que jefes y personal no entraban. Sin politica nueva en staff: expondria los sueldos.
-- 2. tareas_del_dia y recordatorios_tareas: una tarea quitada durante un dia ya no cuenta en ese dia (salvo si se marco);
--    quitada despues, si. El corte es el fin del dia laboral para todos los dias.
-- 3. marcar_tarea: la foto tiene que existir en el bucket tareas y haberla subido quien marca.
-- Mismas firmas que 0024 (create or replace): los permisos se quedan.

-- La persona activa (jefe o personal) de quien llama en ese restaurante: {"staff_id", "area"}, o null si no tiene.
create function public.mi_persona_tareas(p_restaurant uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('staff_id', s.id, 'area', s.area)
  from public.staff s
  where s.id = private.persona_asistencia(p_restaurant);
$$;
revoke all on function public.mi_persona_tareas(uuid) from public, anon;
grant execute on function public.mi_persona_tareas(uuid) to authenticated;

-- La lista de un area y un dia (nulo = hoy). Dueño: cualquier area. Jefe o personal: solo la de su persona.
-- Las tareas son el machote que ya existia ese dia y seguia activo, mas las que se marcaron ese dia (con el texto copiado).
-- Una quitada sale en los dias que terminaron antes de quitarla; el dia en que se quito ya no sale (salvo si se marco).
-- Extras: el dueño y la cabeza ven todas; el personal, las suyas y las que pasaron al area.
-- vino (marco entrada) solo para el dueño, la cabeza o la persona misma; las marcas de asistencia no son de todos.
create or replace function public.tareas_del_dia(p_restaurant uuid, p_area text, p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_dueno boolean := private.has_role(p_restaurant, array['dueno']);
  v_staff uuid := private.persona_asistencia(p_restaurant);
  v_area text;
  v_cabeza boolean;
  v_todo boolean;
  v_tz text;
  v_hoy date;
  v_day date;
  v_fin timestamptz;
  v_corte timestamptz;
  v_out jsonb;
begin
  select s.area into v_area from public.staff s where s.id = v_staff;
  if p_area is null or p_area not in ('sala', 'cocina', 'barra', 'loza')
     or (not v_dueno and v_area is distinct from p_area) then
    raise exception 'sin permiso';
  end if;
  v_cabeza := coalesce(v_area = p_area and private.has_role(p_restaurant, array['jefe']), false);
  v_todo := v_dueno or v_cabeza;

  select coalesce(r.settings->>'timezone', 'America/Mexico_City') into v_tz from public.restaurants r where r.id = p_restaurant;
  v_hoy := private.dia_laboral(now(), v_tz);
  v_day := coalesce(p_day, v_hoy);
  v_fin := ((v_day + 1) + time '06:00') at time zone v_tz;  -- fin del dia laboral
  -- Quitada desde este momento = sigue en la lista: el fin del dia, para cualquier dia.
  v_corte := v_fin;

  select jsonb_build_object(
    'area', p_area, 'day', v_day, 'hoy', v_hoy, 'dueno', v_dueno, 'cabeza', v_cabeza,
    'gente', coalesce((
      select jsonb_agg(jsonb_build_object(
          'staff_id', s.id, 'nombre', s.name, 'con_cuenta', s.user_id is not null,
          'turno', case when sh.id is null then null
                        else jsonb_build_object('entra', to_char(sh.starts_at, 'HH24:MI'), 'sale', to_char(sh.ends_at, 'HH24:MI'),
                                                'cierra', sh.ends_at is null) end,
          'vino', case when sh.id is null or not (v_todo or s.id is not distinct from v_staff) then null
                       else exists (select 1 from public.attendance_marks m
                                    where m.staff_id = s.id and m.day = v_day and m.kind = 'entrada') end)
          order by s.name)
      from public.staff s
      left join public.shifts sh on sh.staff_id = s.id and sh.restaurant_id = s.restaurant_id and sh.day = v_day
      where s.restaurant_id = p_restaurant and s.area = p_area and s.active), '[]'::jsonb),
    'momentos', coalesce((
      select jsonb_agg(jsonb_build_object('momento', x.momento, 'tareas', x.tareas)
                       order by array_position(array['apertura', 'servicio', 'limpieza', 'cierre'], x.momento))
      from (
        select t.momento, jsonb_agg(jsonb_build_object(
            'id', t.id, 'texto', coalesce(c.texto, t.texto), 'pide_foto', t.pide_foto,
            'hecha', case when c.id is null then null
                          else jsonb_build_object('por', coalesce(cs.name, cm.display_name, 'Dueño'), 'a_las', c.done_at,
                                                  'foto', c.foto) end)
            order by t.orden, t.created_at) as tareas
        from public.task_templates t
        left join public.task_checks c on c.template_id = t.id and c.day = v_day
        left join public.staff cs on cs.id = c.staff_id
        left join public.memberships cm on cm.user_id = c.done_by_user and cm.restaurant_id = c.restaurant_id
        where t.restaurant_id = p_restaurant and t.area = p_area
          and (c.id is not null or (t.created_at < v_fin and (t.activa or t.desactivada_at >= v_corte)))
        group by t.momento
      ) x), '[]'::jsonb),
    'extras', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', e.id, 'texto', e.texto, 'para', e.staff_id, 'para_nombre', ps.name,
          'de_nombre', coalesce(dm.display_name, ds.name, 'Dueño'), 'al_area', e.al_area,
          'hecha', case when e.done_at is null then null
                        else jsonb_build_object('por', coalesce(hs.name, hm.display_name, 'Dueño'), 'a_las', e.done_at) end)
          order by e.created_at)
      from (
        select x.*, private.extra_al_area(x.staff_id, x.day, v_tz, now()) as al_area
        from public.task_extras x
        where x.restaurant_id = p_restaurant and x.area = p_area and x.day = v_day
      ) e
      join public.staff ps on ps.id = e.staff_id
      left join public.staff hs on hs.id = e.done_by
      left join public.memberships hm on hm.user_id = e.done_by_user and hm.restaurant_id = e.restaurant_id
      left join public.memberships dm on dm.user_id = e.created_by and dm.restaurant_id = e.restaurant_id
      left join public.staff ds on ds.user_id = e.created_by and ds.restaurant_id = e.restaurant_id
      where v_todo or e.staff_id = v_staff or e.al_area), '[]'::jsonb))
  into v_out;
  return v_out;
end;
$$;

-- Marcar o desmarcar una tarea de hoy. Marca el dueño o alguien del area. Dos marcas a la vez: gana la primera.
-- Regresa {"foto_borrar": ruta|null}: la foto de la marca que se quito, o la que se subio de mas si ya estaba marcada.
create or replace function public.marcar_tarea(p_template uuid, p_day date, p_hecha boolean, p_foto text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t record;
  v_staff uuid;
  v_area text;
  v_foto text;
begin
  select x.id, x.restaurant_id, x.area, x.texto, x.pide_foto, x.activa,
    coalesce(r.settings->>'timezone', 'America/Mexico_City') as tz
  into t
  from public.task_templates x
  join public.restaurants r on r.id = x.restaurant_id
  where x.id = p_template;
  if not found then
    raise exception 'sin permiso';
  end if;
  v_staff := private.persona_asistencia(t.restaurant_id);
  select s.area into v_area from public.staff s where s.id = v_staff;
  if not private.has_role(t.restaurant_id, array['dueno']) and v_area is distinct from t.area then
    raise exception 'sin permiso';
  end if;
  if p_day is distinct from private.dia_laboral(now(), t.tz) then
    raise exception 'Ya cambió el día. Recarga.';
  end if;

  if p_hecha then
    if not t.activa then
      raise exception 'sin permiso';  -- quitada del machote: ya no se marca (desmarcar si se puede)
    end if;
    if t.pide_foto and p_foto is null then
      raise exception 'Esta tarea pide foto.';
    end if;
    if p_foto is not null
       and p_foto !~ ('^' || t.restaurant_id || '/' || t.area || '/' || to_char(p_day, 'YYYY-MM-DD') || '/[0-9a-f-]{36}\.jpg$') then
      raise exception 'sin permiso';
    end if;
    -- La foto ya esta en el bucket y la subio quien marca.
    if p_foto is not null
       and not exists (select 1 from storage.objects o
                       where o.bucket_id = 'tareas' and o.name = p_foto and o.owner_id = (select auth.uid())::text) then
      raise exception 'sin permiso';
    end if;
    insert into public.task_checks (restaurant_id, template_id, day, texto, staff_id, done_by_user, foto)
    values (t.restaurant_id, t.id, p_day, t.texto, v_staff, (select auth.uid()), p_foto)
    on conflict (template_id, day) do nothing;
    if not found then
      v_foto := p_foto;  -- ya estaba marcada: la foto nueva sobra
    end if;
  elsif not p_hecha then
    delete from public.task_checks c where c.template_id = t.id and c.day = p_day
    returning c.foto into v_foto;
  end if;
  return jsonb_build_object('foto_borrar', v_foto);
end;
$$;

-- Avisos automaticos de Tareas. Devuelve cuantos creo. p_ahora solo para probar con horas fijas; la tarea programada usa now().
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
      returning e.id, e.area, e.texto, s.name, s.user_id
    )
    insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
    select r.id, d.user_id, 'tarea_al_area', 'Tareas · ' || initcap(nv.area),
      nv.name || ' no está; su tarea pasó al área: ' || nv.texto, '/' || r.slug || '/tareas', 'tarea_al_area:' || nv.id, true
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
        '/' || r.slug || '/tareas', 'resumen_tareas:' || r.id || ':' || v_ayer, true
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
