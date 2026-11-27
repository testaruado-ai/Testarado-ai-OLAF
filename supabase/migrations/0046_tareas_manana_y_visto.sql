-- 0046 Tareas: mañana en solo lectura y "visto" de las extras (spec 2026-11-27-tareas-manana-y-visto-design, aprobada por Alex).
-- 1. tareas_del_dia: igual que la definición viva (0025 + extra_al_area de 0031), más `aviso` por extra
--    { enviado, visto } del aviso más reciente para quien la tiene, solo para dueño y jefe del área.
-- 2. asignar_extra y reasignar_extra: igual que 0024 y 0031, salvo la url del aviso, que abre el área y el día de la tarea.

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
                        else jsonb_build_object('por', coalesce(hs.name, hm.display_name, 'Dueño'), 'a_las', e.done_at) end,
          -- Nuevo en 0046: solo dueño y jefe del área ven si quien la tiene ya abrió el aviso.
          'aviso', case when not v_todo then null else (
            select jsonb_build_object('enviado', n.created_at, 'visto', n.read_at)
            from public.notificaciones n
            where n.restaurant_id = e.restaurant_id and n.user_id = ps.user_id
              and (n.clave = 'tarea:' || e.id or n.clave like 'paso:' || e.id || ':%')
            order by n.created_at desc limit 1) end)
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

create or replace function public.asignar_extra(p_restaurant uuid, p_staff uuid, p_day date, p_texto text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_mi_area text;
  v_para record;
  v_slug text;
  v_hoy date;
  v_texto text := btrim(coalesce(p_texto, ''));
  v_id uuid;
begin
  select s.area into v_mi_area from public.staff s where s.id = private.persona_asistencia(p_restaurant);
  select s.id, s.area, s.user_id into v_para
  from public.staff s
  where s.id = p_staff and s.restaurant_id = p_restaurant and s.active;
  if not found then
    raise exception 'sin permiso';
  end if;
  if not coalesce(
       private.has_role(p_restaurant, array['dueno'])
       or (private.has_role(p_restaurant, array['jefe']) and v_mi_area = v_para.area), false)
     or v_para.area is null or v_para.area not in ('sala', 'cocina', 'barra', 'loza') then
    raise exception 'sin permiso';
  end if;
  if v_para.user_id is null then
    raise exception 'Esa persona no tiene cuenta.';
  end if;
  select r.slug, private.dia_laboral(now(), coalesce(r.settings->>'timezone', 'America/Mexico_City'))
  into v_slug, v_hoy
  from public.restaurants r where r.id = p_restaurant;
  if p_day is null or p_day not in (v_hoy, v_hoy + 1) then
    raise exception 'La tarea extra es para hoy o mañana.';
  end if;
  if char_length(v_texto) not between 1 and 200 then
    raise exception 'Texto no válido';
  end if;

  insert into public.task_extras (restaurant_id, day, staff_id, area, texto, created_by)
  values (p_restaurant, p_day, v_para.id, v_para.area, v_texto, (select auth.uid()))
  returning id into v_id;
  perform private.avisar(p_restaurant, v_para.user_id, 'tarea', 'Tarea nueva',
    v_texto || case when p_day = v_hoy + 1 then ' (mañana)' else '' end,
    '/' || v_slug || '/tareas?area=' || v_para.area || '&dia=' || p_day, 'tarea:' || v_id, true);
  return v_id;
end;
$$;

create or replace function public.reasignar_extra(p_extra uuid, p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e record;
  v_yo uuid;
  v_mi_area text;
  v_quien text;
  v_para record;
begin
  select x.id, x.restaurant_id, x.staff_id, x.area, x.day, x.texto, x.done_at, r.slug,
    private.dia_laboral(now(), coalesce(r.settings->>'timezone', 'America/Mexico_City')) as hoy
  into e
  from public.task_extras x
  join public.restaurants r on r.id = x.restaurant_id
  where x.id = p_extra
  for update of x;  -- dos pases (o un pase y un marcar) a la vez: el segundo ve lo que dejo el primero
  if not found then
    raise exception 'sin permiso';
  end if;
  v_yo := private.persona_asistencia(e.restaurant_id);
  select s.area, s.name into v_mi_area, v_quien from public.staff s where s.id = v_yo;
  select s.id, s.area, s.user_id into v_para
  from public.staff s
  where s.id = p_staff and s.restaurant_id = e.restaurant_id and s.active;
  if not found then
    raise exception 'sin permiso';
  end if;
  if not coalesce(
       private.has_role(e.restaurant_id, array['dueno'])
       or (private.has_role(e.restaurant_id, array['jefe']) and v_mi_area = v_para.area and v_mi_area = e.area), false)
     or v_para.area is null or v_para.area not in ('sala', 'cocina', 'barra', 'loza') then
    raise exception 'sin permiso';
  end if;
  if e.done_at is not null or e.day not in (e.hoy, e.hoy + 1) then
    raise exception 'Esa tarea ya no se puede pasar.';
  end if;
  if v_para.user_id is null then
    raise exception 'Esa persona no tiene cuenta.';
  end if;
  if v_para.id = e.staff_id then
    raise exception 'Ya es de esa persona.';
  end if;
  -- El dueño no tiene persona: va su nombre de cuenta.
  v_quien := coalesce(v_quien,
    (select m.display_name from public.memberships m where m.user_id = (select auth.uid()) and m.restaurant_id = e.restaurant_id),
    'Alguien');

  update public.task_extras x set staff_id = v_para.id, area = v_para.area, aviso_area_at = null where x.id = e.id;
  perform private.avisar(e.restaurant_id, v_para.user_id, 'tarea', 'Tarea nueva',
    v_quien || ' te pasó una tarea: ' || e.texto || case when e.day = e.hoy + 1 then ' (mañana)' else '' end,
    '/' || e.slug || '/tareas?area=' || v_para.area || '&dia=' || e.day, 'paso:' || e.id || ':' || p_staff, true);
  insert into public.task_log (restaurant_id, area, day, accion, texto, extra_id, de_staff, a_staff, by_user, by_staff)
  values (e.restaurant_id, v_para.area, e.day, 'paso', e.texto, e.id, e.staff_id, v_para.id, (select auth.uid()), v_yo);
end;
$$;
