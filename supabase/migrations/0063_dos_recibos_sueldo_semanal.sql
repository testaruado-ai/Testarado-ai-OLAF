-- 0063 dos recibos (nómina y propina) y sueldo semanal (aprobada por Alex el 2026-12-07; spec 2026-12-07-dos-recibos-y-sueldo-semanal-design).
-- 1. Sueldo semanal: staff.weekly_salary (los sueldos ya capturados ÷ 4) y week_payments.sueldo_semanal. Las columnas
--    mensuales se quedan hasta que la app nueva esté publicada; una migración posterior las quita. Mientras tanto, un
--    trigger transitorio (staff_sueldo_en_sync) mantiene iguales el sueldo semanal y el mensual de staff.
-- 2. Firma del recibo de propina: cinco columnas propina_signed_*, como las de la nómina.
-- 3. Políticas: nadie inserta un pago con la propina firmada; con cualquiera de las dos firmas el pago no se borra; el
--    dueño corrige la propina hasta que se firme su recibo (antes, hasta que se firmara el único recibo).
-- 4. private.recibo_firmado_fijo: candado por recibo. Nómina firmada: fijos sus montos y su firma. Propina firmada: fijos
--    la propina y su firma. Con cualquiera: fijos el id, el restaurante, la semana y la persona, y el pago no se borra.
-- 5. firmar_recibo con p_tipo ('nomina' | 'propina') y p_monto: la nómina ya no espera a la propina; la propina tiene que
--    estar pagada y ser mayor que 0; si llega p_monto, tiene que ser el monto que hay al firmar.
-- 6. firma_revisiones.tipo: una revisión por pago y tipo.
-- 7. ine_para_firmar y registrar_revision_firma con p_tipo.
-- 8. mis_recibos: con la firma de propina; sin bolsa, puntos ni sueldo (el empleado ya no los recibe).
-- 9. Avisos con el tipo de recibo; propina_lista solo si hubo propina; aviso al dueño cuando se firma la propina.

-- 1. ÷ 4: hasta que Andrés capture cada sueldo semanal real, la nómina sale igual que hoy.
alter table public.staff add column weekly_salary numeric(12,2) not null default 0;
update public.staff set weekly_salary = round(monthly_salary / 4, 2);

-- Transitorio, creado después del respaldo (para que este no reescriba monthly_salary): una pestaña con la app anterior
-- (lee y escribe solo monthly_salary) y la app nueva (solo weekly_salary) nunca ven sueldos distintos. La migración que
-- quite las columnas mensuales quita antes este trigger y su función.
create function private.sueldo_en_sync() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.weekly_salary = 0 and new.monthly_salary > 0 then
      new.weekly_salary := round(new.monthly_salary / 4, 2);
    elsif new.monthly_salary = 0 and new.weekly_salary > 0 then
      new.monthly_salary := new.weekly_salary * 4;
    end if;
  elsif new.weekly_salary is distinct from old.weekly_salary then
    new.monthly_salary := new.weekly_salary * 4;
  elsif new.monthly_salary is distinct from old.monthly_salary then
    new.weekly_salary := round(new.monthly_salary / 4, 2);
  end if;
  return new;
end;
$$;
revoke all on function private.sueldo_en_sync() from public, anon, authenticated;
create trigger staff_sueldo_en_sync before insert or update of monthly_salary, weekly_salary on public.staff
  for each row execute function private.sueldo_en_sync();

alter table public.week_payments add column sueldo_semanal numeric(12,2);

-- 2.
alter table public.week_payments
  add column propina_signed_at timestamptz,
  add column propina_signed_name text,
  add column propina_signed_by uuid,
  add column propina_signed_user text,
  add column propina_signed_firma text;

-- 3. Insert de 0048, delete de 0013 y update de 0030, con la firma de propina. El dueño solo puede cambiar las columnas
--    de propina (permiso de 0030), así que el update se cierra con la firma de propina; la nómina firmada la cuida el trigger.
drop policy week_payments_insert on public.week_payments;
create policy week_payments_insert on public.week_payments for insert to authenticated
  with check (private.has_role(restaurant_id, array['dueno'])
    and signed_at is null and signed_name is null and signed_by is null and signed_user is null and signed_firma is null
    and propina_signed_at is null and propina_signed_name is null and propina_signed_by is null
    and propina_signed_user is null and propina_signed_firma is null);

drop policy week_payments_delete on public.week_payments;
create policy week_payments_delete on public.week_payments for delete to authenticated
  using (private.has_role(restaurant_id, array['dueno']) and signed_at is null and propina_signed_at is null);

drop policy week_payments_update on public.week_payments;
create policy week_payments_update on public.week_payments for update to authenticated
  using (private.has_role(restaurant_id, array['dueno']) and propina_signed_at is null)
  with check (private.has_role(restaurant_id, array['dueno']) and propina_signed_at is null);

-- 4. Igual que 0013, por recibo. Sigue bloqueando también el borrado en cascada (al borrar staff o restaurante).
--    Firmar el otro recibo pasa: solo escribe sus propias columnas de firma.
--    sueldo_mensual no entra: una migración posterior la quita (el trigger tronaría) y nadie con sesión puede cambiarla.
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
              new.signed_at, new.signed_name, new.signed_by, new.signed_user, new.signed_firma)
             is distinct from
             (old.dias, old.nomina, old.paid_at, old.sueldo_semanal, old.pago_fijo,
              old.signed_at, old.signed_name, old.signed_by, old.signed_user, old.signed_firma))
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

-- 5. firmar_recibo de 0054 con el tipo de recibo. Se quita la de tres argumentos para que no quede una sobrecarga vieja;
--    quien llame sin p_tipo (la app de hoy) firma la nómina.
--    p_monto: el monto que la persona vio. Entre que la app lo compara y la firma llega (la revisión con IA tarda) el
--    dueño puede corregir la propina; aquí se compara con la fila ya bloqueada. Sin p_monto (la app de hoy) no se compara.
drop function public.firmar_recibo(uuid, text, text);
create function public.firmar_recibo(p_id uuid, p_nombre text, p_firma text default null, p_tipo text default 'nomina',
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
begin
  if p_tipo is null or p_tipo not in ('nomina', 'propina') then raise exception 'Recibo inválido'; end if;
  select private.nombre_completo(s), p.restaurant_id,
         case p_tipo when 'nomina' then p.signed_at else p.propina_signed_at end, p.propina_paid_at,
         case p_tipo when 'nomina' then p.nomina else p.propina end
    into v_staff, v_rid, v_firmado, v_propina_pagada, v_monto
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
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
        signed_user = (select m.username from public.memberships m where m.user_id = v_uid and m.restaurant_id = p.restaurant_id)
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
revoke all on function public.firmar_recibo(uuid, text, text, text, numeric) from public, anon;
grant execute on function public.firmar_recibo(uuid, text, text, text, numeric) to authenticated;

-- 6. 0051 tenía una revisión por pago. Las que ya existan son de la nómina (el único recibo que había).
alter table public.firma_revisiones add column tipo text not null default 'nomina' check (tipo in ('nomina', 'propina'));
alter table public.firma_revisiones
  drop constraint firma_revisiones_week_payment_id_key,
  add constraint firma_revisiones_week_payment_id_tipo_key unique (week_payment_id, tipo);

-- 7. ine_para_firmar de 0052 (mismos avisos que firmar_recibo) y registrar_revision_firma de 0057 (mira la firma de ese
--    tipo y la revisión de ese tipo), con el tipo de recibo. Se quitan las versiones viejas.
drop function public.ine_para_firmar(uuid);
create function public.ine_para_firmar(p_recibo uuid, p_tipo text default 'nomina') returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_ine text;
  v_firmado timestamptz;
  v_propina_pagada timestamptz;
  v_propina numeric;
begin
  if p_tipo is null or p_tipo not in ('nomina', 'propina') then raise exception 'Recibo inválido'; end if;
  select s.ine_frente, case p_tipo when 'nomina' then p.signed_at else p.propina_signed_at end, p.propina_paid_at, p.propina
    into v_ine, v_firmado, v_propina_pagada, v_propina
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where p.id = p_recibo and s.user_id = (select auth.uid());
  if not found then raise exception 'Ese recibo no es tuyo'; end if;
  if v_firmado is not null then raise exception 'Ese recibo ya está firmado'; end if;
  if p_tipo = 'propina' and v_propina_pagada is null then raise exception 'Tu propina todavía no se paga'; end if;
  if p_tipo = 'propina' and v_propina <= 0 then raise exception 'Esa semana no hubo propina'; end if;
  return v_ine;
end;
$$;
revoke all on function public.ine_para_firmar(uuid, text) from public, anon;
grant execute on function public.ine_para_firmar(uuid, text) to authenticated;

drop function public.registrar_revision_firma(uuid, text, text, text);
create function public.registrar_revision_firma(p_recibo uuid, p_resultado text, p_nota text, p_modelo text default null,
  p_tipo text default 'nomina') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rid uuid;
  v_staff uuid;
  v_firmado timestamptz;
  v_ine text;
  v_resultado text := p_resultado;
  v_nota text := btrim(coalesce(p_nota, ''));
begin
  if p_tipo is null or p_tipo not in ('nomina', 'propina') then raise exception 'Recibo inválido'; end if;
  select p.restaurant_id, p.staff_id, case p_tipo when 'nomina' then p.signed_at else p.propina_signed_at end, s.ine_frente
    into v_rid, v_staff, v_firmado, v_ine
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where p.id = p_recibo and s.user_id = (select auth.uid())
  for update of p;
  if not found then raise exception 'Ese recibo no es tuyo'; end if;
  if v_firmado is null then raise exception 'Ese recibo no está firmado'; end if;
  if exists (select 1 from public.firma_revisiones r where r.week_payment_id = p_recibo and r.tipo = p_tipo) then
    raise exception 'Esa firma ya tiene revisión';
  end if;
  if v_resultado is null or v_resultado not in ('se_parece', 'no_se_parece', 'no_se_ve') then
    raise exception 'Resultado inválido';
  end if;
  if char_length(v_nota) not between 1 and 200 then raise exception 'Nota inválida'; end if;
  if v_ine is null then
    v_resultado := 'no_se_ve';
    v_nota := 'Falta su INE';
  end if;

  insert into public.firma_revisiones (week_payment_id, restaurant_id, staff_id, tipo, resultado, nota, modelo)
  values (p_recibo, v_rid, v_staff, p_tipo, v_resultado, v_nota, null);
end;
$$;
revoke all on function public.registrar_revision_firma(uuid, text, text, text, text) from public, anon;
grant execute on function public.registrar_revision_firma(uuid, text, text, text, text) to authenticated;

-- 8. mis_recibos de 0054: sale la firma de propina; salen puntos, sueldo_mensual, bolsa y puntos_total. La propina sigue
--    en null hasta que se paga. dias, asistencia, turnos y ajuste se quedan para pintar los días del recibo de nómina.
drop function public.mis_recibos();
create function public.mis_recibos() returns table (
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

-- 9. Recibo listo (0030): siempre es el de nómina, que ya se puede firmar.
create or replace function private.aviso_recibo_listo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.avisar(new.restaurant_id, s.user_id, 'recibo_listo', 'Nómina',
      'Tu recibo de nómina de ' || private.semana_texto(new.week) || ' está listo para firmar.',
      '/' || r.slug || '/buzon', 'recibo:' || new.id, true)
  from public.staff s
  join public.restaurants r on r.id = s.restaurant_id
  where s.id = new.staff_id and s.restaurant_id = new.restaurant_id and s.user_id is not null;
  return null;
end;
$$;

-- Propina pagada (0030): con propina en $0 no hay recibo de propina, así que no se avisa.
create or replace function private.aviso_propina_lista() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.avisar(new.restaurant_id, s.user_id, 'propina_lista', 'Nómina',
      'Tu recibo de propina de ' || private.semana_texto(new.week) || ' está listo para firmar.',
      '/' || r.slug || '/buzon', 'propina:' || new.id, true)
  from public.staff s
  join public.restaurants r on r.id = s.restaurant_id
  where s.id = new.staff_id and s.restaurant_id = new.restaurant_id and s.user_id is not null and new.propina > 0;
  return null;
end;
$$;

-- Nómina firmada (0017).
create or replace function private.aviso_recibo_firmado() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.avisar(new.restaurant_id, m.user_id, 'recibo_firmado', 'Nómina',
      s.name || ' firmó su recibo de nómina de ' || private.semana_texto(new.week) || '.',
      '/' || r.slug || '/finanzas?seccion=pagar', 'firma:' || new.id, true)
  from public.memberships m
  join public.restaurants r on r.id = m.restaurant_id
  join public.staff s on s.id = new.staff_id and s.restaurant_id = new.restaurant_id
  where m.restaurant_id = new.restaurant_id and m.role = 'dueno';
  return null;
end;
$$;

-- Propina firmada: su propio trigger y su propia clave (con 'firma:' el on conflict do nothing se la tragaría).
create function private.aviso_propina_firmada() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.avisar(new.restaurant_id, m.user_id, 'recibo_firmado', 'Nómina',
      s.name || ' firmó su recibo de propina de ' || private.semana_texto(new.week) || '.',
      '/' || r.slug || '/finanzas?seccion=pagar', 'firma_propina:' || new.id, true)
  from public.memberships m
  join public.restaurants r on r.id = m.restaurant_id
  join public.staff s on s.id = new.staff_id and s.restaurant_id = new.restaurant_id
  where m.restaurant_id = new.restaurant_id and m.role = 'dueno';
  return null;
end;
$$;
revoke all on function private.aviso_propina_firmada() from public, anon, authenticated;
create trigger week_payments_aviso_propina_firmada after update of propina_signed_at on public.week_payments
  for each row when (old.propina_signed_at is null and new.propina_signed_at is not null)
  execute function private.aviso_propina_firmada();
