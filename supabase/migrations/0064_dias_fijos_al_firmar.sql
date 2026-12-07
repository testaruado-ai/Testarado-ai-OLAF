-- 0064 días fijos al firmar (aprobada por Alex el 2026-12-07).
-- El recibo de nómina pinta los siete días de la semana con su marca, y mis_recibos los armaba siempre con la asistencia,
-- los turnos y el ajuste de ese momento: si el dueño movía una falta después de la firma, el recibo firmado (y su PDF)
-- mostraba los días nuevos. Un recibo firmado no debe cambiar cuando se corrige la asistencia.
-- 1. week_payments.signed_asistencia, signed_turnos y signed_ajuste: la foto de los días al firmar. Null = sin foto (sin
--    firmar, firmado antes de 0064 o firmado con la semana sin cerrar).
-- 2. firmar_recibo: al firmar la nómina, el mismo update guarda la foto, calculada por la base con sus propias tablas
--    (nunca con lo que mande la app). Sin turnos esa semana, guarda los días abiertos. La propina no guarda foto.
--    Solo si la semana ya cerró (fecha local del restaurante >= domingo): firmada a media semana, la foto tendría la
--    asistencia hasta ese día y los turnos de toda la semana, y al cerrar pintaría como faltas los días que faltaban.
--    Sin foto, ese recibo se ve como antes de 0064 (con las tablas).
-- 3. mis_recibos: con foto, los días salen de la foto; sin foto, como hasta hoy.
-- 4. recibo_firmado_fijo: con la nómina firmada, la foto queda fija.
-- 5. week_payments_insert: nadie inserta un pago que ya trae foto.
-- Límite conocido: si después el restaurante cambia la regla de "la falta descuenta el descanso", un recibo viejo puede
-- dejar de mostrar sus días; nunca muestra días equivocados.

-- 1.
alter table public.week_payments
  add column signed_asistencia jsonb,
  add column signed_turnos jsonb,
  add column signed_ajuste numeric;

-- 2. firmar_recibo de 0063, con la misma firma (create or replace conserva sus permisos). Solo cambia el update de la
--    nómina. asistencia y ajuste: lo mismo que mis_recibos daba sin firma. turnos: lo mismo, o, sin turnos esa semana,
--    los días que el restaurante abre (closed_weekdays usa isodow, 1 = lunes). Con la semana sin cerrar (v_cerrada falso,
--    fecha local como en recordatorios_cortes de 0062) las tres quedan en null.
create or replace function public.firmar_recibo(p_id uuid, p_nombre text, p_firma text default null, p_tipo text default 'nomina',
  p_monto numeric default null)
returns table (signed_at timestamptz, signed_name text)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_staff text;
  v_rid uuid;
  v_firmado timestamptz;
  v_propina_pagada timestamptz;
  v_monto numeric;
  v_cerrada boolean;
begin
  if p_tipo is null or p_tipo not in ('nomina', 'propina') then raise exception 'Recibo inválido'; end if;
  select private.nombre_completo(s), p.restaurant_id,
         case p_tipo when 'nomina' then p.signed_at else p.propina_signed_at end, p.propina_paid_at,
         case p_tipo when 'nomina' then p.nomina else p.propina end,
         (now() at time zone coalesce(x.settings->>'timezone', 'America/Mexico_City'))::date >= p.week + 6
    into v_staff, v_rid, v_firmado, v_propina_pagada, v_monto, v_cerrada
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  join public.restaurants x on x.id = p.restaurant_id
  where p.id = p_id and s.user_id = v_uid
  for update of p;
  if not found then raise exception 'Ese recibo no es tuyo'; end if;
  if v_firmado is not null then raise exception 'Ese recibo ya está firmado'; end if;
  if p_tipo = 'propina' and v_propina_pagada is null then raise exception 'Tu propina todavía no se paga'; end if;
  if p_tipo = 'propina' and v_monto <= 0 then raise exception 'Esa semana no hubo propina'; end if;
  if p_monto is not null and round(p_monto, 2) is distinct from round(v_monto, 2) then
    raise exception 'Tu recibo cambió, ábrelo de nuevo';
  end if;

  -- La firma ya está en el bucket, en su carpeta y la subió él.
  if p_firma is null or p_firma !~ ('^' || v_rid || '/' || v_uid || '/[0-9a-f-]{36}\.png$')
     or not exists (select 1 from storage.objects o
                    where o.bucket_id = 'firmas' and o.name = p_firma and o.owner_id = v_uid::text) then
    raise exception 'Dibuja tu firma';
  end if;

  if p_tipo = 'nomina' then
    return query
    update public.week_payments p
    set signed_at = now(), signed_name = v_staff, signed_by = v_uid, signed_firma = p_firma,
        signed_user = (select m.username from public.memberships m where m.user_id = v_uid and m.restaurant_id = p.restaurant_id),
        signed_asistencia = case when v_cerrada then coalesce((
          select jsonb_agg(jsonb_build_object('day', a.day, 'points', a.points) order by a.day)
          from public.attendance a
          where a.staff_id = p.staff_id and a.restaurant_id = p.restaurant_id
            and a.day between p.week and p.week + 6 and a.points > 0
        ), '[]'::jsonb) end,
        signed_turnos = case when v_cerrada then coalesce((
          select jsonb_agg(distinct t.day)
          from public.shifts t
          where t.staff_id = p.staff_id and t.restaurant_id = p.restaurant_id
            and t.day between p.week and p.week + 6
        ), (
          select jsonb_agg(p.week + d.n order by d.n)
          from generate_series(0, 6) d (n)
          join public.restaurants x on x.id = p.restaurant_id
          where extract(isodow from p.week + d.n)::int not in
            (select (jsonb_array_elements_text(coalesce(x.settings->'closed_weekdays', '[]'::jsonb)))::int)
        ), '[]'::jsonb) end,
        signed_ajuste = case when v_cerrada then coalesce((
          select j.delta from public.attendance_adjust j
          where j.staff_id = p.staff_id and j.restaurant_id = p.restaurant_id and j.week = p.week
        ), 0) end
    where p.id = p_id
    returning p.signed_at, p.signed_name;
  else
    return query
    update public.week_payments p
    set propina_signed_at = now(), propina_signed_name = v_staff, propina_signed_by = v_uid, propina_signed_firma = p_firma,
        propina_signed_user = (select m.username from public.memberships m where m.user_id = v_uid and m.restaurant_id = p.restaurant_id)
    where p.id = p_id
    returning p.propina_signed_at, p.propina_signed_name;
  end if;
end;
$$;

-- 3. mis_recibos de 0063, mismas columnas (create or replace conserva sus permisos). Con foto (signed_asistencia no null;
--    '[]' también es foto) los días salen de ella; sin foto, de las tablas, como hasta hoy.
create or replace function public.mis_recibos() returns table (
  id uuid, week date, dias numeric, nomina numeric, propina numeric, pago_fijo boolean,
  signed_at timestamptz, signed_name text, signed_firma text,
  propina_signed_at timestamptz, propina_signed_name text, propina_signed_firma text,
  staff_name text, staff_area text, asistencia jsonb, turnos jsonb, ajuste numeric, propina_pagada boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.week, p.dias, p.nomina,
    case when p.propina_paid_at is null then null else p.propina end,
    p.pago_fijo,
    p.signed_at, p.signed_name, p.signed_firma,
    p.propina_signed_at, p.propina_signed_name, p.propina_signed_firma,
    private.nombre_completo(s), s.area,
    case when p.signed_asistencia is not null then p.signed_asistencia else coalesce((
      select jsonb_agg(jsonb_build_object('day', a.day, 'points', a.points) order by a.day)
      from public.attendance a
      where a.staff_id = p.staff_id and a.restaurant_id = p.restaurant_id
        and a.day between p.week and p.week + 6 and a.points > 0
    ), '[]'::jsonb) end,
    case when p.signed_asistencia is not null then p.signed_turnos else coalesce((
      select jsonb_agg(distinct t.day)
      from public.shifts t
      where t.staff_id = p.staff_id and t.restaurant_id = p.restaurant_id
        and t.day between p.week and p.week + 6
    ), '[]'::jsonb) end,
    case when p.signed_asistencia is not null then p.signed_ajuste else coalesce((
      select j.delta from public.attendance_adjust j
      where j.staff_id = p.staff_id and j.restaurant_id = p.restaurant_id and j.week = p.week
    ), 0) end,
    p.propina_paid_at is not null
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where s.user_id = (select auth.uid())
  order by p.week desc;
$$;

-- 4. recibo_firmado_fijo de 0063, con la foto en el grupo de la nómina. Firmar la nómina pasa: con signed_at en null
--    ese grupo no se mira.
create or replace function private.recibo_firmado_fijo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.signed_at is null and old.propina_signed_at is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then raise exception 'Ese recibo ya está firmado'; end if;
  if (new.id, new.restaurant_id, new.week, new.staff_id) is distinct from (old.id, old.restaurant_id, old.week, old.staff_id)
     or (old.signed_at is not null
         and (new.dias, new.nomina, new.paid_at, new.sueldo_semanal, new.pago_fijo,
              new.signed_at, new.signed_name, new.signed_by, new.signed_user, new.signed_firma,
              new.signed_asistencia, new.signed_turnos, new.signed_ajuste)
             is distinct from
             (old.dias, old.nomina, old.paid_at, old.sueldo_semanal, old.pago_fijo,
              old.signed_at, old.signed_name, old.signed_by, old.signed_user, old.signed_firma,
              old.signed_asistencia, old.signed_turnos, old.signed_ajuste))
     or (old.propina_signed_at is not null
         and (new.puntos, new.propina, new.bolsa, new.puntos_total, new.propina_paid_at,
              new.propina_signed_at, new.propina_signed_name, new.propina_signed_by, new.propina_signed_user, new.propina_signed_firma)
             is distinct from
             (old.puntos, old.propina, old.bolsa, old.puntos_total, old.propina_paid_at,
              old.propina_signed_at, old.propina_signed_name, old.propina_signed_by, old.propina_signed_user, old.propina_signed_firma)) then
    raise exception 'Ese recibo ya está firmado';
  end if;
  return new;
end;
$$;

-- 5. week_payments_insert de 0063, más la foto. El update no hace falta tocarlo: el dueño no tiene permiso de update en
--    esas columnas (solo en las de propina, 0030).
drop policy week_payments_insert on public.week_payments;
create policy week_payments_insert on public.week_payments for insert to authenticated
  with check (private.has_role(restaurant_id, array['dueno'])
    and signed_at is null and signed_name is null and signed_by is null and signed_user is null and signed_firma is null
    and propina_signed_at is null and propina_signed_name is null and propina_signed_by is null
    and propina_signed_user is null and propina_signed_firma is null
    and signed_asistencia is null and signed_turnos is null and signed_ajuste is null);
