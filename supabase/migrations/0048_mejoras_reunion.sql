-- 0048 mejoras de la reunión con Andrés (30 nov, OK de Alex esa noche).
-- 1. Venta de bebidas (con IVA, opcional) en el corte y en la venta del día: alimentos = venta − bebidas.
-- 2. INE de frente y de vuelta en la ficha de cada persona (bucket privado, solo el dueño).
-- 3. Firma dibujada con el dedo en el recibo (bucket privado); firmar_recibo la exige.
-- 4. Olaf: turno completo de 8 h y medio de 4 h (turnos reales de 7 a 15 y de 15 a 23).
-- Todo es aditivo: la versión en línea sigue funcionando (parámetros nuevos con default null).

-- 1. Venta de bebidas.
alter table public.cortes add column bebidas numeric(12,2)
  check (bebidas >= 0 and bebidas <> 'NaN' and bebidas <= cash + debit + credit);
alter table public.sales_days add column bebidas numeric(12,2)
  check (bebidas >= 0 and bebidas <> 'NaN' and bebidas <= cash + debit + credit);

drop function public.enviar_corte(uuid, date, numeric, numeric, numeric, numeric, text, text);
create function public.enviar_corte(p_restaurant uuid, p_day date, p_cash numeric, p_cash_tips numeric,
  p_debit numeric, p_credit numeric, p_nota text, p_foto text, p_bebidas numeric default null) returns uuid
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
  if p_bebidas is not null and (p_bebidas < 0 or p_bebidas = 'NaN' or round(p_bebidas, 2) > round(p_cash, 2) + round(p_debit, 2) + round(p_credit, 2)) then
    raise exception 'La venta de bebidas no puede ser mayor que la venta del día';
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

  insert into public.cortes (restaurant_id, day, cash, cash_tips, debit, credit, bebidas, nota, foto, subido_por)
  values (p_restaurant, p_day, round(p_cash, 2), round(p_cash_tips, 2), round(p_debit, 2), round(p_credit, 2),
          round(p_bebidas, 2), v_nota, p_foto, v_uid)
  on conflict (restaurant_id, day) do update
    set cash = excluded.cash, cash_tips = excluded.cash_tips, debit = excluded.debit, credit = excluded.credit,
        bebidas = excluded.bebidas,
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
revoke all on function public.enviar_corte(uuid, date, numeric, numeric, numeric, numeric, text, text, numeric) from public, anon;
grant execute on function public.enviar_corte(uuid, date, numeric, numeric, numeric, numeric, text, text, numeric) to authenticated;

-- Igual que 0029, más la venta de bebidas.
create or replace function public.aprobar_corte(p_corte uuid) returns void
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

  insert into public.sales_days (restaurant_id, day, cash, cash_tips, debit, credit, bebidas)
  values (c.restaurant_id, c.day, c.cash, c.cash_tips, c.debit, c.credit, c.bebidas)
  on conflict (restaurant_id, day) do update
    set cash = excluded.cash, cash_tips = excluded.cash_tips, debit = excluded.debit, credit = excluded.credit,
        bebidas = excluded.bebidas;

  update public.cortes set estado = 'aprobado', motivo = null, revisado_por = v_uid, revisado_at = now() where id = c.id;

  select r.slug into v_slug from public.restaurants r where r.id = c.restaurant_id;
  if c.subido_por is not null then
    perform private.avisar(c.restaurant_id, c.subido_por, 'corte_aprobado', 'Caja',
      'Tu corte del ' || private.dia_texto(c.day) || ' fue aprobado',
      '/' || v_slug || '/caja', 'corte_aprobado:' || c.id, true);
  end if;
end;
$$;

-- 2. INE. Ruta: <restaurante>/<persona>/<uuid>.jpg. Sube, ve y borra solo el dueño del restaurante de la ruta
-- (private.foto_caja(.., true) es "dueño de ese restaurante" con el uuid ya validado).
alter table public.staff add column ine_frente text, add column ine_vuelta text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ine', 'ine', false, 1048576, array['image/jpeg'])
on conflict do nothing;

create policy ine_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ine' and private.foto_caja((storage.foldername(name))[1], true));
create policy ine_select on storage.objects for select to authenticated
  using (bucket_id = 'ine' and private.foto_caja((storage.foldername(name))[1], true));
create policy ine_delete on storage.objects for delete to authenticated
  using (bucket_id = 'ine' and private.foto_caja((storage.foldername(name))[1], true));

-- 3. Firma dibujada. Ruta: <restaurante>/<usuario>/<uuid>.png. Sube cada quien en su carpeta si es del restaurante;
-- la ve él mismo o el dueño. No se borra: es parte del recibo.
alter table public.week_payments add column signed_firma text;

create function private.miembro_txt(p_rid text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_rid ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then private.is_member(p_rid::uuid) else false end;
$$;
revoke all on function private.miembro_txt(text) from public, anon;
grant execute on function private.miembro_txt(text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('firmas', 'firmas', false, 307200, array['image/png'])
on conflict do nothing;

create policy firmas_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'firmas' and (storage.foldername(name))[2] = (select auth.uid())::text
    and private.miembro_txt((storage.foldername(name))[1]));
create policy firmas_select on storage.objects for select to authenticated
  using (bucket_id = 'firmas'
    and (((storage.foldername(name))[2] = (select auth.uid())::text and private.miembro_txt((storage.foldername(name))[1]))
         or private.foto_caja((storage.foldername(name))[1], true)));

-- Nadie inserta un recibo ya firmado (0013), tampoco con firma dibujada.
drop policy week_payments_insert on public.week_payments;
create policy week_payments_insert on public.week_payments for insert to authenticated
  with check (private.has_role(restaurant_id, array['dueno'])
    and signed_at is null and signed_name is null and signed_by is null and signed_user is null and signed_firma is null);

-- Igual que 0030, más la firma dibujada (obligatoria). p_firma con default para que la versión en línea
-- reciba "Dibuja tu firma" en vez de "función no encontrada".
drop function public.firmar_recibo(uuid, text);
create function public.firmar_recibo(p_id uuid, p_nombre text, p_firma text default null) returns table (signed_at timestamptz, signed_name text)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_staff text;
  v_rid uuid;
  v_firmado timestamptz;
  v_propina_pagada timestamptz;
  v_norm text;
  v_primero text;
begin
  select s.name, p.restaurant_id, p.signed_at, p.propina_paid_at into v_staff, v_rid, v_firmado, v_propina_pagada
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where p.id = p_id and s.user_id = v_uid
  for update of p;
  if not found then raise exception 'Ese recibo no es tuyo'; end if;
  if v_firmado is not null then raise exception 'Ese recibo ya está firmado'; end if;
  if v_propina_pagada is null then raise exception 'Podrás firmar cuando se pague tu propina'; end if;

  v_norm := lower(translate(v_nombre, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'));
  v_primero := split_part(lower(translate(btrim(v_staff), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), ' ', 1);
  if char_length(v_nombre) not between 2 and 80
     or v_nombre !~ ' '
     or v_primero = ''
     or not (v_primero = any(string_to_array(v_norm, ' '))) then
    raise exception 'Escribe tu nombre completo, como aparece en tu identificación';
  end if;

  -- La firma ya está en el bucket, en su carpeta y la subió él.
  if p_firma is null or p_firma !~ ('^' || v_rid || '/' || v_uid || '/[0-9a-f-]{36}\.png$')
     or not exists (select 1 from storage.objects o
                    where o.bucket_id = 'firmas' and o.name = p_firma and o.owner_id = v_uid::text) then
    raise exception 'Dibuja tu firma';
  end if;

  return query
  update public.week_payments p
  set signed_at = now(), signed_name = v_nombre, signed_by = v_uid, signed_firma = p_firma,
      signed_user = (select m.username from public.memberships m where m.user_id = v_uid and m.restaurant_id = p.restaurant_id)
  where p.id = p_id
  returning p.signed_at, p.signed_name;
end;
$$;
revoke all on function public.firmar_recibo(uuid, text, text) from public, anon;
grant execute on function public.firmar_recibo(uuid, text, text) to authenticated;

-- mis_recibos de 0030 más la firma dibujada.
drop function public.mis_recibos();
create function public.mis_recibos() returns table (
  id uuid, week date, dias numeric, puntos numeric, nomina numeric, propina numeric,
  sueldo_mensual numeric, pago_fijo boolean, bolsa numeric, puntos_total numeric,
  signed_at timestamptz, signed_name text, staff_name text, staff_area text, asistencia jsonb,
  turnos jsonb, ajuste numeric, propina_pagada boolean, signed_firma text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.week, p.dias, p.puntos, p.nomina,
    case when p.propina_paid_at is null then null else p.propina end,
    p.sueldo_mensual, p.pago_fijo,
    case when p.propina_paid_at is null then null else p.bolsa end,
    case when p.propina_paid_at is null then null else p.puntos_total end,
    p.signed_at, p.signed_name, s.name, s.area,
    coalesce((
      select jsonb_agg(jsonb_build_object('day', a.day, 'points', a.points) order by a.day)
      from public.attendance a
      where a.staff_id = p.staff_id and a.restaurant_id = p.restaurant_id
        and a.day between p.week and p.week + 6 and a.points > 0
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(distinct t.day)
      from public.shifts t
      where t.staff_id = p.staff_id and t.restaurant_id = p.restaurant_id
        and t.day between p.week and p.week + 6
    ), '[]'::jsonb),
    coalesce((
      select j.delta from public.attendance_adjust j
      where j.staff_id = p.staff_id and j.restaurant_id = p.restaurant_id and j.week = p.week
    ), 0),
    p.propina_paid_at is not null,
    p.signed_firma
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where s.user_id = (select auth.uid())
  order by p.week desc;
$$;
revoke all on function public.mis_recibos() from public, anon;
grant execute on function public.mis_recibos() to authenticated;

-- 4. Olaf: turnos de 8 h y medio turno de 4 h.
update public.restaurants
set settings = jsonb_set(jsonb_set(settings, '{asistencia,completo_h}', '8'), '{asistencia,medio_h}', '4')
where slug = 'olaf' and settings ? 'asistencia';
