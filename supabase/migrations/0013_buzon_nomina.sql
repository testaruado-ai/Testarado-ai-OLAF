-- 0013 buzon de nomina: cuentas con usuario, recibos en la plataforma y firma escrita.
alter table public.staff add column user_id uuid references auth.users(id) on delete set null;
alter table public.staff add constraint staff_restaurant_user_key unique (user_id, restaurant_id);
alter table public.memberships add column username text;

-- El recibo congela todo lo que muestra; la firma empieza en null.
alter table public.week_payments
  add column sueldo_mensual numeric(12,2),
  add column pago_fijo boolean,
  add column bolsa numeric(12,2),
  add column puntos_total numeric(6,1),
  add column signed_at timestamptz,
  add column signed_name text,
  add column signed_by uuid,
  add column signed_user text;

-- Ids de staff ligados al usuario que llama.
create function private.my_staff_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select s.id from public.staff s where s.user_id = (select auth.uid());
$$;
revoke all on function private.my_staff_ids() from public, anon;
grant execute on function private.my_staff_ids() to authenticated;

create policy week_payments_select_own on public.week_payments for select to authenticated
  using (staff_id in (select private.my_staff_ids()));

-- Solo el dueño inserta, y siempre sin firma (no se puede falsificar un recibo firmado).
drop policy week_payments_insert on public.week_payments;
create policy week_payments_insert on public.week_payments for insert to authenticated
  with check (private.has_role(restaurant_id, array['dueno'])
    and signed_at is null and signed_name is null and signed_by is null and signed_user is null);

-- Un recibo firmado ya no se puede quitar.
drop policy week_payments_delete on public.week_payments;
create policy week_payments_delete on public.week_payments for delete to authenticated
  using (private.has_role(restaurant_id, array['dueno']) and signed_at is null);

-- Tambien bloquea el borrado en cascada (al borrar staff o restaurante) y cualquier update de un recibo firmado.
create function private.recibo_firmado_fijo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.signed_at is not null then raise exception 'Ese recibo ya está firmado'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger week_payments_firmado_fijo before update or delete on public.week_payments
  for each row execute function private.recibo_firmado_fijo();

-- Sus recibos, del mas nuevo al mas viejo, con su asistencia de esa semana.
create function public.mis_recibos() returns table (
  id uuid, week date, dias numeric, puntos numeric, nomina numeric, propina numeric,
  sueldo_mensual numeric, pago_fijo boolean, bolsa numeric, puntos_total numeric,
  signed_at timestamptz, signed_name text, staff_name text, staff_area text, asistencia jsonb)
language sql stable security definer set search_path = '' as $$
  select p.id, p.week, p.dias, p.puntos, p.nomina, p.propina,
    p.sueldo_mensual, p.pago_fijo, p.bolsa, p.puntos_total,
    p.signed_at, p.signed_name, s.name, s.area,
    coalesce((
      select jsonb_agg(jsonb_build_object('day', a.day, 'points', a.points) order by a.day)
      from public.attendance a
      where a.staff_id = p.staff_id and a.restaurant_id = p.restaurant_id
        and a.day between p.week and p.week + 6 and a.points > 0
    ), '[]'::jsonb)
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where s.user_id = (select auth.uid())
  order by p.week desc;
$$;
revoke all on function public.mis_recibos() from public, anon;
grant execute on function public.mis_recibos() to authenticated;

-- Firma: solo la persona del recibo, una vez, con su nombre completo.
create function public.firmar_recibo(p_id uuid, p_nombre text) returns table (signed_at timestamptz, signed_name text)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_nombre text := btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g'));
  v_staff text;
  v_firmado timestamptz;
  v_norm text;
  v_primero text;
begin
  select s.name, p.signed_at into v_staff, v_firmado
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where p.id = p_id and s.user_id = v_uid
  for update of p;
  if not found then raise exception 'Ese recibo no es tuyo'; end if;
  if v_firmado is not null then raise exception 'Ese recibo ya está firmado'; end if;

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

-- Datos (idempotentes): usuario de las cuentas actuales, ligue de Paco, Cristian y Edras, modulo buzon.
update public.memberships m set username = split_part(u.email, '@', 1)
from auth.users u where u.id = m.user_id and m.username is null;

update public.staff s set user_id = m.user_id
from public.memberships m
where s.user_id is null and m.restaurant_id = s.restaurant_id and m.display_name = s.name
  and m.role in ('jefe', 'personal') and s.active and s.name in ('Paco', 'Cristian', 'Edras');

update public.restaurants set modules = array_append(modules, 'buzon')
where slug = 'olaf' and not ('buzon' = any(modules));
