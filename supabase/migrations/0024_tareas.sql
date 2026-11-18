-- 0024 tareas del dia, limpieza y grupos por area (spec 2026-11-17-tareas-limpieza-design; se aplica solo con el OK de Alex).
-- 1. Machote (task_templates) por area y momento: lo ven los miembros, solo el dueño lo cambia (RLS). Quitar = activa false.
-- 2. Lista del dia compartida por area: task_checks guarda quien marco, a que hora y una copia del texto. Solo por RPC.
-- 3. Extras (task_extras) de una persona, para hoy o mañana. Pasan al area si la persona no trabaja (private.extra_al_area). Solo por RPC.
-- 4. Fotos en el bucket privado tareas, ruta <restaurant_id>/<area>/<dia>/<uuid>.jpg.
-- 5. Avisos tarea, aviso_area, tarea_al_area y resumen_tareas (todos con push). recordatorios_tareas corre en su propia tarea 'tareas'.
-- Areas: sala, cocina, barra y loza (staff.area). Hoy = private.dia_laboral (cambia a las 06:00 hora local).
-- Quien: el dueño ve y hace todo; la cabeza (jefe cuya persona es del area) ve su area, asigna extras y avisa;
-- el personal ve su area, sus extras y las que pasaron al area.

create table public.task_templates (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  area text not null check (area in ('sala', 'cocina', 'barra', 'loza')),
  momento text not null check (momento in ('apertura', 'servicio', 'limpieza', 'cierre')),
  texto text not null check (char_length(btrim(texto)) between 1 and 200),
  orden integer not null default 0,
  pide_foto boolean not null default false,
  activa boolean not null default true,
  desactivada_at timestamptz,  -- cuando se quito (la pone el trigger); para que los dias pasados la conserven
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, restaurant_id)
);
create index on public.task_templates (restaurant_id, area);
create trigger set_updated_at before update on public.task_templates
  for each row execute function private.set_updated_at();

-- Quitar (activa true -> false) guarda la hora; volver a activarla la borra.
create function private.task_template_desactivada() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.activa and not new.activa then
    new.desactivada_at := now();
  elsif new.activa then
    new.desactivada_at := null;
  end if;
  return new;
end;
$$;
revoke all on function private.task_template_desactivada() from public, anon, authenticated;
create trigger desactivada_at before update on public.task_templates
  for each row execute function private.task_template_desactivada();

-- Lo ven los miembros; solo el dueño agrega y cambia. Sin borrar: quitar es activa = false.
-- Area y momento no se cambian despues de crear, para que las marcas de dias pasados se queden donde se hicieron.
revoke all on public.task_templates from anon, authenticated;
grant select on public.task_templates to authenticated;
grant insert (restaurant_id, area, momento, texto, orden, pide_foto, activa) on public.task_templates to authenticated;
grant update (texto, orden, pide_foto, activa) on public.task_templates to authenticated;
alter table public.task_templates enable row level security;
create policy task_templates_select on public.task_templates for select to authenticated
  using (private.is_member(restaurant_id));
create policy task_templates_insert on public.task_templates for insert to authenticated
  with check (private.has_role(restaurant_id, array['dueno']));
create policy task_templates_update on public.task_templates for update to authenticated
  using (private.has_role(restaurant_id, array['dueno'])) with check (private.has_role(restaurant_id, array['dueno']));

-- Una marca por tarea y dia laboral. staff_id = persona de quien marco (nula para el dueño); done_by_user = su cuenta, siempre.
create table public.task_checks (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  template_id uuid not null,
  day date not null,
  texto text not null,  -- copia del texto con el que se hizo
  staff_id uuid references public.staff(id) on delete set null,
  done_by_user uuid references auth.users(id) on delete set null,
  foto text,
  done_at timestamptz not null default now(),
  unique (template_id, day),
  foreign key (template_id, restaurant_id) references public.task_templates(id, restaurant_id) on delete cascade
);
create index on public.task_checks (restaurant_id, day);
create index on public.task_checks (template_id, restaurant_id);
create index on public.task_checks (staff_id);
create index on public.task_checks (done_by_user);

-- Extra de una persona para un dia. area = la de la persona al asignarla.
-- done_by = persona de quien la hizo (nula para el dueño); done_by_user = su cuenta, siempre.
create table public.task_extras (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  day date not null,
  staff_id uuid not null,
  area text not null check (area in ('sala', 'cocina', 'barra', 'loza')),
  texto text not null check (char_length(texto) between 1 and 200),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  done_at timestamptz,
  done_by uuid references public.staff(id) on delete set null,
  done_by_user uuid references auth.users(id) on delete set null,
  aviso_area_at timestamptz,  -- cuando se aviso que paso al area (una sola vez)
  foreign key (staff_id, restaurant_id) references public.staff(id, restaurant_id) on delete cascade
);
create index on public.task_extras (restaurant_id, day);
create index on public.task_extras (staff_id, restaurant_id);
create index on public.task_extras (created_by);
create index on public.task_extras (done_by);
create index on public.task_extras (done_by_user);

-- Marcas y extras: nadie las lee ni escribe directo, solo las RPC de abajo.
revoke all on public.task_checks, public.task_extras from anon, authenticated;
alter table public.task_checks enable row level security;
alter table public.task_extras enable row level security;

-- Una extra pasa al area si su persona no tiene turno ese dia, o si lo tenia y no marco entrada una hora despues de su entrada.
create function private.extra_al_area(p_staff uuid, p_day date, p_tz text, p_ahora timestamptz) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((
    select p_ahora > ((p_day + sh.starts_at) at time zone p_tz) + interval '1 hour'
      -- Una entrada tarde no la regresa: sigue en el area (y a la vista de su persona).
      and not exists (select 1 from public.attendance_marks m
                      where m.staff_id = p_staff and m.day = p_day and m.kind = 'entrada'
                        and m.at <= ((p_day + sh.starts_at) at time zone p_tz) + interval '1 hour')
    from public.shifts sh
    where sh.staff_id = p_staff and sh.day = p_day), true);
$$;

-- Cabezas de un area: cuentas con rol jefe cuya persona (activa) es de esa area. Puede haber mas de una.
create function private.cabezas(p_restaurant uuid, p_area text) returns table (user_id uuid)
language sql stable set search_path = '' as $$
  select m.user_id
  from public.memberships m
  join public.staff s on s.user_id = m.user_id and s.restaurant_id = m.restaurant_id
  where m.restaurant_id = p_restaurant and m.role = 'jefe' and s.active and s.area = p_area;
$$;

-- Fotos: quien llama es dueño del restaurante de la ruta, o jefe o personal de esa area (la cabeza entra aqui).
-- Compara como texto: una ruta rara no truena.
create function private.foto_tareas(p_rid text, p_area text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.memberships m
    left join public.staff s on s.user_id = m.user_id and s.restaurant_id = m.restaurant_id and s.active
    where m.user_id = (select auth.uid()) and m.restaurant_id::text = p_rid
      and (m.role = 'dueno' or (m.role in ('jefe', 'personal') and s.area = p_area)));
$$;
revoke all on function private.foto_tareas(text, text) from public, anon;
grant execute on function private.foto_tareas(text, text) to authenticated;

-- Bucket privado de fotos: JPEG de hasta 1 MB. Suben el dueño o alguien del area. Ven y borran quien la subio, el dueño
-- o alguien del area (quien desmarca borra la foto que regresa foto_borrar; Storage pide ver la fila para borrarla).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tareas', 'tareas', false, 1048576, array['image/jpeg'])
on conflict do nothing;

create policy tareas_fotos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'tareas'
    and private.foto_tareas((storage.foldername(name))[1], (storage.foldername(name))[2]));
create policy tareas_fotos_select on storage.objects for select to authenticated
  using (bucket_id = 'tareas'
    and (owner_id = (select auth.uid())::text
         or private.foto_tareas((storage.foldername(name))[1], (storage.foldername(name))[2])));
create policy tareas_fotos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'tareas'
    and (owner_id = (select auth.uid())::text
         or private.foto_tareas((storage.foldername(name))[1], (storage.foldername(name))[2])));

-- Tipos de aviso: los de 0022 mas los cuatro de Tareas.
alter table public.notificaciones drop constraint notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check check (tipo in (
  'recibo_listo', 'entrada', 'salida', 'marca', 'sin_salida', 'recibo_firmado', 'sin_salida_equipo',
  'pedido_sin_llegar', 'pedido_recordatorio',
  'tarea', 'aviso_area', 'tarea_al_area', 'resumen_tareas'));

-- La lista de un area y un dia (nulo = hoy). Dueño: cualquier area. Jefe o personal: solo la de su persona.
-- Las tareas son el machote que ya existia ese dia y seguia activo, mas las que se marcaron ese dia (con el texto copiado).
-- Un dia pasado conserva las que se quitaron ese dia o despues; hoy y mañana ya no muestran las quitadas (no se pueden marcar).
-- Extras: el dueño y la cabeza ven todas; el personal, las suyas y las que pasaron al area.
-- vino (marco entrada) solo para el dueño, la cabeza o la persona misma; las marcas de asistencia no son de todos.
create function public.tareas_del_dia(p_restaurant uuid, p_area text, p_day date default null) returns jsonb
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
  -- Quitada desde este momento = sigue en la lista: inicio del dia si ya paso, fin del dia si es hoy o mañana.
  v_corte := ((case when v_day < v_hoy then v_day else v_day + 1 end) + time '06:00') at time zone v_tz;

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
create function public.marcar_tarea(p_template uuid, p_day date, p_hecha boolean, p_foto text default null) returns jsonb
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

-- Marcar o desmarcar una extra de hoy. Puede el dueño, su persona, la cabeza del area o, si paso al area, cualquiera del area.
create function public.marcar_extra(p_extra uuid, p_day date, p_hecha boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e record;
  v_staff uuid;
  v_area text;
begin
  select x.id, x.restaurant_id, x.staff_id, x.area, x.day, coalesce(r.settings->>'timezone', 'America/Mexico_City') as tz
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
    update public.task_extras x set done_at = null, done_by = null, done_by_user = null where x.id = e.id;
  end if;
end;
$$;

-- Asignar una extra a una persona con cuenta, para hoy o mañana. El dueño a cualquiera; la cabeza solo a su area.
-- Le llega un aviso tarea a esa cuenta.
create function public.asignar_extra(p_restaurant uuid, p_staff uuid, p_day date, p_texto text) returns uuid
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
    '/' || v_slug || '/tareas', 'tarea:' || v_id, true);
  return v_id;
end;
$$;

-- Aviso a la gente con cuenta de un area (o de todas, solo el dueño), menos a quien lo manda. Regresa cuantos avisos creo.
create function public.avisar_area(p_restaurant uuid, p_area text, p_texto text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_mi_area text;
  v_texto text := btrim(coalesce(p_texto, ''));
  v_clave text := 'aviso_area:' || gen_random_uuid();
  v_slug text;
  v_n integer;
begin
  select s.area into v_mi_area from public.staff s where s.id = private.persona_asistencia(p_restaurant);
  if not coalesce(
       (p_area = 'todas' and private.has_role(p_restaurant, array['dueno']))
       or (p_area in ('sala', 'cocina', 'barra', 'loza')
           and (private.has_role(p_restaurant, array['dueno'])
                or (private.has_role(p_restaurant, array['jefe']) and p_area = v_mi_area))), false) then
    raise exception 'sin permiso';
  end if;
  if char_length(v_texto) not between 1 and 200 then
    raise exception 'Texto no válido';
  end if;
  select r.slug into v_slug from public.restaurants r where r.id = p_restaurant;

  insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
  select p_restaurant, s.user_id, 'aviso_area', 'Aviso · ' || initcap(s.area), v_texto, '/' || v_slug || '/tareas', v_clave, true
  from public.staff s
  join public.memberships m on m.user_id = s.user_id and m.restaurant_id = s.restaurant_id
  where s.restaurant_id = p_restaurant and s.active and s.user_id <> (select auth.uid())
    and (s.area = p_area or (p_area = 'todas' and s.area in ('sala', 'cocina', 'barra', 'loza')))
  on conflict (user_id, clave) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- Avisos automaticos de Tareas. Devuelve cuantos creo. p_ahora solo para probar con horas fijas; la tarea programada usa now().
create function private.recordatorios_tareas(p_ahora timestamptz default now()) returns integer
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
             and (t.activa or t.desactivada_at >= (v_ayer + time '06:00') at time zone r.tz)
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

revoke all on function public.tareas_del_dia(uuid, text, date), public.marcar_tarea(uuid, date, boolean, text),
  public.marcar_extra(uuid, date, boolean), public.asignar_extra(uuid, uuid, date, text), public.avisar_area(uuid, text, text)
  from public, anon;
grant execute on function public.tareas_del_dia(uuid, text, date), public.marcar_tarea(uuid, date, boolean, text),
  public.marcar_extra(uuid, date, boolean), public.asignar_extra(uuid, uuid, date, text), public.avisar_area(uuid, text, text)
  to authenticated;
revoke all on function private.extra_al_area(uuid, date, text, timestamptz), private.cabezas(uuid, text),
  private.recordatorios_tareas(timestamptz)
  from public, anon, authenticated;

-- Tarea programada propia cada 5 min: si algo de Tareas falla, no deshace ni frena la tarea avisos (0017, 0022), que no cambia.
-- El push sale al instante por el trigger de 0021. Idempotente: si ya existe, se reemplaza.
select cron.unschedule(j.jobid) from cron.job j where j.jobname = 'tareas';
select cron.schedule('tareas', '*/5 * * * *', $$ select private.recordatorios_tareas(); $$);

-- Datos (idempotente): modulo tareas en Olaf.
update public.restaurants set modules = array_append(modules, 'tareas') where slug = 'olaf' and not ('tareas' = any(modules));
