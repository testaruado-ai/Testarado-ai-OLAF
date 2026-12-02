-- 0054: apellidos de la persona del equipo (Alex, 1 dic). Andrés los edita en Ajustes › Usuarios.
-- staff.name sigue siendo el nombre corto que se ve en toda la app; el recibo lleva el nombre completo.
alter table public.staff
  add column apellido_paterno text check (char_length(apellido_paterno) <= 40),
  add column apellido_materno text check (char_length(apellido_materno) <= 40);

-- Nombre(s) + apellido paterno + materno, sin espacios de sobra. Igual que nombreCompleto en lib/usuarios.ts.
create function private.nombre_completo(s public.staff) returns text
language sql immutable set search_path = '' as $$
  select concat_ws(' ', nullif(btrim(s.name), ''), nullif(btrim(s.apellido_paterno), ''), nullif(btrim(s.apellido_materno), ''));
$$;

-- mis_recibos de 0048: staff_name pasa a ser el nombre completo.
create or replace function public.mis_recibos() returns table (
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
    p.signed_at, p.signed_name, private.nombre_completo(s), s.area,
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

-- firmar_recibo de 0053: signed_name guarda el nombre completo.
create or replace function public.firmar_recibo(p_id uuid, p_nombre text, p_firma text default null) returns table (signed_at timestamptz, signed_name text)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_staff text;
  v_rid uuid;
  v_firmado timestamptz;
  v_propina_pagada timestamptz;
begin
  select private.nombre_completo(s), p.restaurant_id, p.signed_at, p.propina_paid_at into v_staff, v_rid, v_firmado, v_propina_pagada
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where p.id = p_id and s.user_id = v_uid
  for update of p;
  if not found then raise exception 'Ese recibo no es tuyo'; end if;
  if v_firmado is not null then raise exception 'Ese recibo ya está firmado'; end if;
  if v_propina_pagada is null then raise exception 'Podrás firmar cuando se pague tu propina'; end if;

  -- La firma ya está en el bucket, en su carpeta y la subió él.
  if p_firma is null or p_firma !~ ('^' || v_rid || '/' || v_uid || '/[0-9a-f-]{36}\.png$')
     or not exists (select 1 from storage.objects o
                    where o.bucket_id = 'firmas' and o.name = p_firma and o.owner_id = v_uid::text) then
    raise exception 'Dibuja tu firma';
  end if;

  return query
  update public.week_payments p
  set signed_at = now(), signed_name = v_staff, signed_by = v_uid, signed_firma = p_firma,
      signed_user = (select m.username from public.memberships m where m.user_id = v_uid and m.restaurant_id = p.restaurant_id)
  where p.id = p_id
  returning p.signed_at, p.signed_name;
end;
$$;
