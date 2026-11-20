-- 0029 caja: corte diario, vales de tarjeta y gastos (spec 2026-11-19-caja-corte-gastos-design; aprobada por Alex el 2026-11-19).
-- 1. cortes: el jefe de sala lo envía con enviar_corte (foto + 4 montos); el dueño lo aprueba (los montos pasan a sales_days) o lo rechaza.
-- 2. gastos: gastos del dueño (origen 'dueno') y vales de la tarjeta (origen 'tarjeta', con foto) en una misma tabla.
-- 3. private.jefe_de_sala(rid): dueño, o jefe con 'sala' en memberships.areas.
-- 4. Bucket privado 'caja' (JPEG, 1 MB), tipos de aviso nuevos y datos de Olaf.

-- Quien llama es el dueño, o jefe con área de sala, de ese restaurante. Se usa en políticas: authenticated puede ejecutarla.
create function private.jefe_de_sala(rid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.restaurant_id = rid and m.user_id = (select auth.uid())
      and (m.role = 'dueno' or (m.role = 'jefe' and 'sala' = any (m.areas))));
$$;

-- Día laboral (corte a las 06:00) de un instante en la zona del restaurante. dia_laboral no se le da a authenticated; las políticas usan esta.
create function private.dia_caja(rid uuid, ts timestamptz) returns date
language sql stable security definer set search_path = '' as $$
  select private.dia_laboral(ts, coalesce(r.settings->>'timezone', 'America/Mexico_City'))
  from public.restaurants r where r.id = rid;
$$;

-- Fotos del bucket: la ruta empieza con el id del restaurante (texto; una ruta rara no truena).
-- p_solo_dueno true: solo el dueño. false: dueño o jefe de sala.
create function private.foto_caja(p_rid text, p_solo_dueno boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_rid ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then case when p_solo_dueno then private.has_role(p_rid::uuid, array['dueno'])
                        else private.jefe_de_sala(p_rid::uuid) end
              else false end;
$$;

-- "mié 18 nov": día corto en español sin depender del idioma del servidor.
create function private.dia_texto(p_dia date) returns text
language sql immutable set search_path = '' as $$
  select (array['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'])[extract(dow from p_dia)::int + 1]
    || ' ' || extract(day from p_dia)::int || ' '
    || (array['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'])[extract(month from p_dia)::int];
$$;

revoke all on function private.jefe_de_sala(uuid), private.dia_caja(uuid, timestamptz),
  private.foto_caja(text, boolean), private.dia_texto(date) from public, anon, authenticated;
grant execute on function private.jefe_de_sala(uuid), private.dia_caja(uuid, timestamptz),
  private.foto_caja(text, boolean) to authenticated;

create table public.cortes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  day date not null,
  cash numeric(12,2) not null check (cash >= 0 and cash <> 'NaN'),
  cash_tips numeric(12,2) not null check (cash_tips >= 0 and cash_tips <> 'NaN'),
  debit numeric(12,2) not null check (debit >= 0 and debit <> 'NaN'),
  credit numeric(12,2) not null check (credit >= 0 and credit <> 'NaN'),
  nota text check (char_length(nota) <= 200),
  foto text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobado', 'rechazado')),
  motivo text check (char_length(motivo) between 1 and 120),
  subido_por uuid references auth.users(id) on delete set null,
  subido_at timestamptz not null default now(),
  revisado_por uuid references auth.users(id) on delete set null,
  revisado_at timestamptz,
  unique (restaurant_id, day)
);
-- El unique (restaurant_id, day) ya sirve de índice por restaurante y día.
create index on public.cortes (subido_por);
create index on public.cortes (revisado_por);

create table public.gastos (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  day date not null,
  monto numeric(12,2) not null check (monto > 0 and monto <> 'NaN'),
  concepto text not null check (char_length(concepto) between 1 and 80),
  categoria text check (char_length(categoria) between 1 and 60),
  origen text not null check (origen in ('dueno', 'tarjeta')),
  foto text,
  creado_por uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (foto is null or foto like restaurant_id::text || '/gastos/%'),
  check (origen <> 'tarjeta' or foto is not null),
  check (origen <> 'dueno' or categoria is not null)
);
create index on public.gastos (restaurant_id, day);
create index on public.gastos (creado_por);

-- Mismo endurecimiento que las demás tablas (0002, 0026). cortes: solo leer; se escribe con las funciones de abajo.
revoke all on public.cortes, public.gastos from anon, authenticated;
grant select on public.cortes to authenticated;
-- creado_por y created_at siempre toman su valor por omisión (como 0024): nadie los escribe.
grant select, delete on public.gastos to authenticated;
grant insert (restaurant_id, day, monto, concepto, categoria, origen, foto) on public.gastos to authenticated;
grant update (day, monto, concepto, categoria, origen, foto) on public.gastos to authenticated;
alter table public.cortes enable row level security;
alter table public.gastos enable row level security;

create policy cortes_select on public.cortes for select to authenticated using (private.jefe_de_sala(restaurant_id));

-- Dueño: todo. Jefe de sala: ve los vales, inserta solo los suyos (hoy o 7 días antes) y borra su vale el mismo día.
create policy gastos_select on public.gastos for select to authenticated
  using (private.has_role(restaurant_id, array['dueno'])
         or (origen = 'tarjeta' and private.jefe_de_sala(restaurant_id)));
create policy gastos_insert on public.gastos for insert to authenticated
  with check (private.has_role(restaurant_id, array['dueno'])
              or (origen = 'tarjeta' and private.jefe_de_sala(restaurant_id)
                  and creado_por = (select auth.uid())
                  and day between private.dia_caja(restaurant_id, now()) - 7 and private.dia_caja(restaurant_id, now())));
create policy gastos_update on public.gastos for update to authenticated
  using (private.has_role(restaurant_id, array['dueno'])) with check (private.has_role(restaurant_id, array['dueno']));
create policy gastos_delete on public.gastos for delete to authenticated
  using (private.has_role(restaurant_id, array['dueno'])
         or (origen = 'tarjeta' and private.jefe_de_sala(restaurant_id) and creado_por = (select auth.uid())
             and private.dia_caja(restaurant_id, created_at) = private.dia_caja(restaurant_id, now())));

-- Tipos de aviso: los de 0024 más los tres del corte.
alter table public.notificaciones drop constraint notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check check (tipo in (
  'recibo_listo', 'entrada', 'salida', 'marca', 'sin_salida', 'recibo_firmado', 'sin_salida_equipo',
  'pedido_sin_llegar', 'pedido_recordatorio',
  'tarea', 'aviso_area', 'tarea_al_area', 'resumen_tareas',
  'corte_listo', 'corte_aprobado', 'corte_rechazado'));

-- Crea o reemplaza el corte de un día mientras no esté aprobado. Avisa a cada dueño.
create function public.enviar_corte(p_restaurant uuid, p_day date, p_cash numeric, p_cash_tips numeric,
  p_debit numeric, p_credit numeric, p_nota text, p_foto text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_slug text;
  v_hoy date;
  v_id uuid;
  v_nota text := nullif(btrim(p_nota), '');
begin
  if v_uid is null or not private.jefe_de_sala(p_restaurant) then
    raise exception 'Solo un jefe de sala o el dueño suben el corte';
  end if;
  select r.slug, private.dia_caja(r.id, now()) into v_slug, v_hoy from public.restaurants r where r.id = p_restaurant;
  if p_day is null or p_day not between v_hoy - 7 and v_hoy then
    raise exception 'Ese día no se puede';
  end if;
  if p_cash is null or p_cash_tips is null or p_debit is null or p_credit is null
     or least(p_cash, p_cash_tips, p_debit, p_credit) < 0
     or 'NaN'::numeric = any (array[p_cash, p_cash_tips, p_debit, p_credit]) then
    raise exception 'Revisa los montos';
  end if;
  if char_length(coalesce(v_nota, '')) > 200 then
    raise exception 'La nota es muy larga';
  end if;
  -- La foto ya está en el bucket, la subió quien envía y es de la carpeta de ese día (como 0025).
  if p_foto is null or p_foto not like p_restaurant::text || '/cortes/' || to_char(p_day, 'YYYY-MM-DD') || '/%'
     or not exists (select 1 from storage.objects o
                    where o.bucket_id = 'caja' and o.name = p_foto and o.owner_id = v_uid::text) then
    raise exception 'Falta la foto del corte';
  end if;

  insert into public.cortes (restaurant_id, day, cash, cash_tips, debit, credit, nota, foto, subido_por)
  values (p_restaurant, p_day, round(p_cash, 2), round(p_cash_tips, 2), round(p_debit, 2), round(p_credit, 2), v_nota, p_foto, v_uid)
  on conflict (restaurant_id, day) do update
    set cash = excluded.cash, cash_tips = excluded.cash_tips, debit = excluded.debit, credit = excluded.credit,
        nota = excluded.nota, foto = excluded.foto, subido_por = excluded.subido_por, subido_at = now(),
        estado = 'pendiente', motivo = null, revisado_por = null, revisado_at = null
    where public.cortes.estado <> 'aprobado'
  returning id into v_id;
  if v_id is null then
    raise exception 'Ese corte ya fue aprobado';
  end if;

  -- Cada envío avisa de nuevo (clave con la hora): un corte reenviado vuelve a estar listo.
  perform private.avisar(p_restaurant, m.user_id, 'corte_listo', 'Caja',
      'Corte del ' || private.dia_texto(p_day) || ' listo para aprobar',
      '/' || v_slug || '/caja', 'corte_listo:' || v_id || ':' || extract(epoch from clock_timestamp()), true)
  from public.memberships m
  where m.restaurant_id = p_restaurant and m.role = 'dueno';
  return v_id;
end;
$$;

-- Aprueba: los montos pasan a la venta de ese día (encima de lo que hubiera). Solo el dueño.
create function public.aprobar_corte(p_corte uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.cortes;
  v_uid uuid := (select auth.uid());
  v_slug text;
begin
  select * into c from public.cortes where id = p_corte for update;
  if not found or v_uid is null or not private.has_role(c.restaurant_id, array['dueno']) then
    raise exception 'Solo el dueño aprueba cortes';
  end if;
  if c.estado = 'aprobado' then
    raise exception 'Ese corte ya fue aprobado';
  end if;

  insert into public.sales_days (restaurant_id, day, cash, cash_tips, debit, credit)
  values (c.restaurant_id, c.day, c.cash, c.cash_tips, c.debit, c.credit)
  on conflict (restaurant_id, day) do update
    set cash = excluded.cash, cash_tips = excluded.cash_tips, debit = excluded.debit, credit = excluded.credit;

  update public.cortes set estado = 'aprobado', motivo = null, revisado_por = v_uid, revisado_at = now() where id = c.id;

  select r.slug into v_slug from public.restaurants r where r.id = c.restaurant_id;
  if c.subido_por is not null then
    perform private.avisar(c.restaurant_id, c.subido_por, 'corte_aprobado', 'Caja',
      'Tu corte del ' || private.dia_texto(c.day) || ' fue aprobado',
      '/' || v_slug || '/caja', 'corte_aprobado:' || c.id, true);
  end if;
end;
$$;

-- Rechaza con motivo (1 a 120 caracteres); quien lo subió puede mandarlo otra vez. Solo el dueño.
create function public.rechazar_corte(p_corte uuid, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.cortes;
  v_uid uuid := (select auth.uid());
  v_slug text;
  v_motivo text := btrim(p_motivo);
begin
  select * into c from public.cortes where id = p_corte for update;
  if not found or v_uid is null or not private.has_role(c.restaurant_id, array['dueno']) then
    raise exception 'Solo el dueño aprueba cortes';
  end if;
  if c.estado = 'aprobado' then
    raise exception 'Ese corte ya fue aprobado';
  end if;
  if coalesce(v_motivo, '') = '' then
    raise exception 'Escribe el motivo';
  end if;
  if char_length(v_motivo) > 120 then
    raise exception 'El motivo es muy largo';
  end if;

  update public.cortes set estado = 'rechazado', motivo = v_motivo, revisado_por = v_uid, revisado_at = now() where id = c.id;

  select r.slug into v_slug from public.restaurants r where r.id = c.restaurant_id;
  if c.subido_por is not null then
    perform private.avisar(c.restaurant_id, c.subido_por, 'corte_rechazado', 'Caja',
      'Tu corte del ' || private.dia_texto(c.day) || ' se rechazó: ' || v_motivo,
      '/' || v_slug || '/caja', 'corte_rechazado:' || c.id || ':' || extract(epoch from clock_timestamp()), true);
  end if;
end;
$$;

revoke all on function public.enviar_corte(uuid, date, numeric, numeric, numeric, numeric, text, text),
  public.aprobar_corte(uuid), public.rechazar_corte(uuid, text) from public, anon;
grant execute on function public.enviar_corte(uuid, date, numeric, numeric, numeric, numeric, text, text),
  public.aprobar_corte(uuid), public.rechazar_corte(uuid, text) to authenticated;

-- Bucket privado de fotos: JPEG de hasta 1 MB. Sube el dueño o un jefe de sala del restaurante de la ruta (carpeta 1).
-- Ve y borra el dueño, o el jefe solo lo que subió él.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('caja', 'caja', false, 1048576, array['image/jpeg'])
on conflict do nothing;

create policy caja_fotos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'caja' and (storage.foldername(name))[2] in ('cortes', 'gastos')
    and private.foto_caja((storage.foldername(name))[1], false));
create policy caja_fotos_select on storage.objects for select to authenticated
  using (bucket_id = 'caja'
    and (private.foto_caja((storage.foldername(name))[1], true)
         or (owner_id = (select auth.uid())::text and private.foto_caja((storage.foldername(name))[1], false))));
create policy caja_fotos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'caja'
    and (private.foto_caja((storage.foldername(name))[1], true)
         or (owner_id = (select auth.uid())::text and private.foto_caja((storage.foldername(name))[1], false))));

-- Olaf: módulo caja (sin duplicar) y las 8 categorías de gasto.
update public.restaurants
set modules = case when 'caja' = any (modules) then modules else array_append(modules, 'caja') end,
    settings = jsonb_set(settings, '{gastos_categorias}',
      '["Proveedores de cocina","Proveedores de barra","Personal","Gastos fijos","Recursos humanos","Digitales","Marketing","Otros"]'::jsonb)
where slug = 'olaf';
