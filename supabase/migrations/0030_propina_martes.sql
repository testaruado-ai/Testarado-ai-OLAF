-- 0030 propina hasta el martes (OK general de Alex del 2026-11-19, después de revisión).
-- 1. week_payments.propina_paid_at: la nómina se paga el domingo y la propina el martes. Hasta entonces el recibo no la muestra ni se puede firmar.
-- 2. El dueño edita propina, bolsa, puntos y propina_paid_at mientras el recibo no esté firmado.
-- 3. La persona ya no lee week_payments directo (se veía la propina): solo por mis_recibos().
-- 4. Avisos: "nómina en tu buzón" al pagar el domingo y "ya puedes ver tu propina" al pagar el martes.

-- 1. Columna y backfill: lo ya pagado cuenta como propina pagada (sin avisos: el trigger de abajo aún no existe).
alter table public.week_payments add column propina_paid_at timestamptz;
alter table public.week_payments disable trigger week_payments_firmado_fijo;
update public.week_payments set propina_paid_at = paid_at;
alter table public.week_payments enable trigger week_payments_firmado_fijo;

-- 2. Solo esas columnas y solo el dueño, solo si no está firmado (la firma además la protege week_payments_firmado_fijo, 0013).
grant update (propina, bolsa, puntos, puntos_total, propina_paid_at) on public.week_payments to authenticated;
create policy week_payments_update on public.week_payments for update to authenticated
  using (private.has_role(restaurant_id, array['dueno']) and signed_at is null)
  with check (private.has_role(restaurant_id, array['dueno']) and signed_at is null);

-- 3. Sin lectura directa para la persona.
drop policy week_payments_select_own on public.week_payments;

-- 4. mis_recibos de 0014 más propina_pagada; propina, bolsa y puntos_total salen null hasta que se paga la propina.
drop function public.mis_recibos();
create function public.mis_recibos() returns table (
  id uuid, week date, dias numeric, puntos numeric, nomina numeric, propina numeric,
  sueldo_mensual numeric, pago_fijo boolean, bolsa numeric, puntos_total numeric,
  signed_at timestamptz, signed_name text, staff_name text, staff_area text, asistencia jsonb,
  turnos jsonb, ajuste numeric, propina_pagada boolean)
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
    p.propina_paid_at is not null
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where s.user_id = (select auth.uid())
  order by p.week desc;
$$;
revoke all on function public.mis_recibos() from public, anon;
grant execute on function public.mis_recibos() to authenticated;

-- 5. Firma: igual que 0013, pero no se firma hasta que se pague la propina.
create or replace function public.firmar_recibo(p_id uuid, p_nombre text) returns table (signed_at timestamptz, signed_name text)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_staff text;
  v_firmado timestamptz;
  v_propina_pagada timestamptz;
  v_norm text;
  v_primero text;
begin
  select s.name, p.signed_at, p.propina_paid_at into v_staff, v_firmado, v_propina_pagada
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

  return query
  update public.week_payments p
  set signed_at = now(), signed_name = v_nombre, signed_by = v_uid,
      signed_user = (select m.username from public.memberships m where m.user_id = v_uid and m.restaurant_id = p.restaurant_id)
  where p.id = p_id
  returning p.signed_at, p.signed_name;
end;
$$;
revoke all on function public.firmar_recibo(uuid, text) from public, anon;
grant execute on function public.firmar_recibo(uuid, text) to authenticated;

-- 6. Aviso al insertar (0017): sin propina pagada solo dice que la nómina ya está en el buzón.
create or replace function private.aviso_recibo_listo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.avisar(new.restaurant_id, s.user_id, 'recibo_listo', 'Nómina',
      case when new.propina_paid_at is null
           then 'Tu nómina de ' || private.semana_texto(new.week) || ' ya está en tu buzón.'
           else 'Tu recibo de ' || private.semana_texto(new.week) || ' está listo para firmar.' end,
      '/' || r.slug || '/buzon', 'recibo:' || new.id, true)
  from public.staff s
  join public.restaurants r on r.id = s.restaurant_id
  where s.id = new.staff_id and s.restaurant_id = new.restaurant_id and s.user_id is not null;
  return null;
end;
$$;

-- 7. Aviso al pagar la propina (el martes).
create function private.aviso_propina_lista() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.avisar(new.restaurant_id, s.user_id, 'propina_lista', 'Nómina',
      'Ya puedes ver tu propina de ' || private.semana_texto(new.week) || ' y firmar tu recibo.',
      '/' || r.slug || '/buzon', 'propina:' || new.id, true)
  from public.staff s
  join public.restaurants r on r.id = s.restaurant_id
  where s.id = new.staff_id and s.restaurant_id = new.restaurant_id and s.user_id is not null;
  return null;
end;
$$;
revoke all on function private.aviso_propina_lista() from public, anon, authenticated;
create trigger week_payments_aviso_propina after update of propina_paid_at on public.week_payments
  for each row when (old.propina_paid_at is null and new.propina_paid_at is not null)
  execute function private.aviso_propina_lista();

-- 7b. Propina 0: el recibo nace completo aunque la app no mande propina_paid_at (corre antes del aviso de recibo listo).
create function private.propina_cero_pagada() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.propina_paid_at is null and new.propina = 0 then
    new.propina_paid_at := new.paid_at;
  end if;
  return new;
end;
$$;
revoke all on function private.propina_cero_pagada() from public, anon, authenticated;
create trigger week_payments_propina_cero before insert on public.week_payments
  for each row execute function private.propina_cero_pagada();

-- 8. Tipos de aviso: los de 0029 más propina_lista.
alter table public.notificaciones drop constraint notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check check (tipo in (
  'recibo_listo', 'entrada', 'salida', 'marca', 'sin_salida', 'recibo_firmado', 'sin_salida_equipo',
  'pedido_sin_llegar', 'pedido_recordatorio',
  'tarea', 'aviso_area', 'tarea_al_area', 'resumen_tareas',
  'corte_listo', 'corte_aprobado', 'corte_rechazado',
  'propina_lista'));
