-- 0031 Tareas: pasar una extra a otra persona e historial del dia (spec 2026-11-19-tareas-reasignar-historial-design;
-- se aplica solo con el OK de Alex).
-- 1. task_log: lo que paso en la lista (marco, desmarco, paso). Solo crece. Nadie la lee ni la escribe directo: solo las RPC.
-- 2. marcar_tarea y marcar_extra (mismas firmas, los permisos se quedan): cuando de verdad marcan o desmarcan, escriben en task_log.
-- 3. reasignar_extra: el dueño o la cabeza pasan una extra sin hacer (hoy o mañana) a otra persona con cuenta, con aviso.
-- 4. historial_tareas: lo de un area y un dia, del mas nuevo al mas viejo. Solo el dueño o la cabeza del area.
-- 5. recordatorios_tareas: la clave de tarea_al_area lleva la persona, para que una extra pasada vuelva a avisar.
--    Ojo: supabase/tests/0024_tareas.sql (lineas 343-350) espera la clave vieja 'tarea_al_area:<id>'.

create table public.task_log (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  area text not null check (area in ('sala', 'cocina', 'barra', 'loza')),
  day date not null,  -- dia laboral
  accion text not null check (accion in ('marco', 'desmarco', 'paso')),
  texto text not null,  -- copia del texto
  con_foto boolean not null default false,
  template_id uuid references public.task_templates(id) on delete set null,  -- null en extras
  extra_id uuid references public.task_extras(id) on delete set null,  -- null en machote
  de_staff uuid references public.staff(id) on delete set null,  -- solo en paso
  a_staff uuid references public.staff(id) on delete set null,  -- solo en paso
  by_user uuid references auth.users(id) on delete set null,  -- cuenta de quien lo hizo
  by_staff uuid references public.staff(id) on delete set null,  -- su persona; null para el dueño
  at timestamptz not null default clock_timestamp()  -- clock_timestamp: varias acciones en una transaccion quedan en orden
);
create index on public.task_log (restaurant_id, area, day);
create index on public.task_log (template_id);
create index on public.task_log (extra_id);
create index on public.task_log (de_staff);
create index on public.task_log (a_staff);
create index on public.task_log (by_user);
create index on public.task_log (by_staff);

revoke all on public.task_log from anon, authenticated;
alter table public.task_log enable row level security;

-- Marcar o desmarcar una tarea de hoy. Marca el dueño o alguien del area. Dos marcas a la vez: gana la primera.
-- Regresa {"foto_borrar": ruta|null}: la foto de la marca que se quito, o la que se subio de mas si ya estaba marcada.
-- Solo la marca que entra y el desmarcar que borra algo quedan en task_log.
create or replace function public.marcar_tarea(p_template uuid, p_day date, p_hecha boolean, p_foto text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t record;
  v_staff uuid;
  v_area text;
  v_foto text;
  v_texto text;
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
    else
      insert into public.task_log (restaurant_id, area, day, accion, texto, con_foto, template_id, by_user, by_staff)
      values (t.restaurant_id, t.area, p_day, 'marco', t.texto, p_foto is not null, t.id, (select auth.uid()), v_staff);
    end if;
  elsif not p_hecha then
    delete from public.task_checks c where c.template_id = t.id and c.day = p_day
    returning c.foto, c.texto into v_foto, v_texto;
    if found then
      insert into public.task_log (restaurant_id, area, day, accion, texto, con_foto, template_id, by_user, by_staff)
      values (t.restaurant_id, t.area, p_day, 'desmarco', v_texto, v_foto is not null, t.id, (select auth.uid()), v_staff);
    end if;
  end if;
  return jsonb_build_object('foto_borrar', v_foto);
end;
$$;

-- Marcar o desmarcar una extra de hoy. Puede el dueño, su persona, la cabeza del area o, si paso al area, cualquiera del area.
-- Solo un cambio de verdad (estaba sin hacer y se marca, o hecha y se desmarca) queda en task_log.
create or replace function public.marcar_extra(p_extra uuid, p_day date, p_hecha boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e record;
  v_staff uuid;
  v_area text;
begin
  select x.id, x.restaurant_id, x.staff_id, x.area, x.day, x.texto, coalesce(r.settings->>'timezone', 'America/Mexico_City') as tz
  into e
  from public.task_extras x
  join public.restaurants r on r.id = x.restaurant_id
  where x.id = p_extra;
  if not found then
    raise exception 'sin permiso';
  end if;
  v_staff := private.persona_asistencia(e.restaurant_id);
  select s.area into v_area from public.staff s where s.id = v_staff;
  if not coalesce(
       private.has_role(e.restaurant_id, array['dueno'])
       or e.staff_id = v_staff
       or (v_area = e.area and (private.has_role(e.restaurant_id, array['jefe'])
                                or private.extra_al_area(e.staff_id, e.day, e.tz, now()))), false) then
    raise exception 'sin permiso';
  end if;
  if p_day is distinct from private.dia_laboral(now(), e.tz) or e.day is distinct from p_day then
    raise exception 'Ya cambió el día. Recarga.';
  end if;

  if p_hecha then
    update public.task_extras x set done_at = now(), done_by = v_staff, done_by_user = (select auth.uid())
    where x.id = e.id and x.done_at is null;
  elsif not p_hecha then
    update public.task_extras x set done_at = null, done_by = null, done_by_user = null
    where x.id = e.id and x.done_at is not null;
  end if;
  if p_hecha is not null and found then
    insert into public.task_log (restaurant_id, area, day, accion, texto, extra_id, by_user, by_staff)
    values (e.restaurant_id, e.area, e.day, case when p_hecha then 'marco' else 'desmarco' end, e.texto, e.id,
            (select auth.uid()), v_staff);
  end if;
end;
$$;

-- Pasar una extra sin hacer (de hoy o mañana) a otra persona activa con cuenta, haya pasado al area o no.
-- El dueño a cualquiera; la cabeza solo dentro de su area (la de la extra y la de la persona nueva).
-- La extra queda en el area de la persona nueva y vuelve a contar su hora de gracia (aviso_area_at = null).
-- Le llega un aviso tarea a esa cuenta y queda un paso en task_log (en el area nueva).
create function public.reasignar_extra(p_extra uuid, p_staff uuid) returns void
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
    '/' || e.slug || '/tareas', 'paso:' || e.id || ':' || p_staff, true);
  insert into public.task_log (restaurant_id, area, day, accion, texto, extra_id, de_staff, a_staff, by_user, by_staff)
  values (e.restaurant_id, v_para.area, e.day, 'paso', e.texto, e.id, e.staff_id, v_para.id, (select auth.uid()), v_yo);
end;
$$;

-- Avisos automaticos de Tareas. Devuelve cuantos creo. p_ahora solo para probar con horas fijas; la tarea programada usa now().
-- Igual que 0025, salvo la clave de tarea_al_area: lleva la persona, para que una extra pasada a otra persona
-- (reasignar_extra borra aviso_area_at) vuelva a avisar si la nueva tampoco llega.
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
      nv.name || ' no está; su tarea pasó al área: ' || nv.texto, '/' || r.slug || '/tareas',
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

-- Historial de un area y un dia: [{at, accion, texto, con_foto, quien, de, a}] por at desc. de y a solo en paso.
-- quien = la persona; si no hay (el dueño), el nombre de la cuenta. Solo el dueño o una cabeza de esa area.
create function public.historial_tareas(p_restaurant uuid, p_area text, p_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(private.has_role(p_restaurant, array['dueno'])
       or (select auth.uid()) in (select c.user_id from private.cabezas(p_restaurant, p_area) c), false) then
    raise exception 'sin permiso';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'at', l.at, 'accion', l.accion, 'texto', l.texto, 'con_foto', l.con_foto,
        'quien', coalesce(bs.name, bm.display_name, 'Alguien'), 'de', ds.name, 'a', az.name)
        order by l.at desc)
    from public.task_log l
    left join public.staff bs on bs.id = l.by_staff
    left join public.memberships bm on bm.user_id = l.by_user and bm.restaurant_id = l.restaurant_id
    left join public.staff ds on ds.id = l.de_staff
    left join public.staff az on az.id = l.a_staff
    where l.restaurant_id = p_restaurant and l.area = p_area and l.day = p_day), '[]'::jsonb);
end;
$$;

revoke all on function public.reasignar_extra(uuid, uuid), public.historial_tareas(uuid, text, date) from public, anon;
grant execute on function public.reasignar_extra(uuid, uuid), public.historial_tareas(uuid, text, date) to authenticated;
