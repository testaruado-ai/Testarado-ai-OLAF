-- 0055: de la llamada del 3 dic con Andrés. Todo es aditivo: la app publicada sigue funcionando igual.
-- 1. Propina con tarjeta en el corte y en la venta, como sale en el Corte X de Wansoft (crédito y débito aparte).
--    La fórmula de la bolsa (ingreso total con propinas − comisión de la terminal, por el % de propina) vive en la app.
-- 2. Total del ticket de la terminal y hasta 2 fotos más por corte; el aviso al dueño dice si no cuadra.
-- 3. Asistencias y puntos de propina fijos: lo que el dueño escribe queda tal cual, sin moverse con el cálculo.
-- 4. Actividad registra el cambio de costo de un vino (los precios ya se registraban).

-- 1 y 2 -------------------------------------------------------------------------------------------------------
alter table public.cortes
  add column credit_tips numeric(12,2) not null default 0 check (credit_tips >= 0 and credit_tips <> 'NaN'),
  add column debit_tips numeric(12,2) not null default 0 check (debit_tips >= 0 and debit_tips <> 'NaN'),
  add column terminal_total numeric(12,2) check (terminal_total >= 0 and terminal_total <> 'NaN'),
  add column fotos text[] not null default '{}' check (cardinality(fotos) <= 2);

alter table public.sales_days
  add column credit_tips numeric(12,2) not null default 0 check (credit_tips >= 0 and credit_tips <> 'NaN'),
  add column debit_tips numeric(12,2) not null default 0 check (debit_tips >= 0 and debit_tips <> 'NaN');

-- Con parámetros nuevos un "create or replace" dejaría dos funciones y PostgREST no sabría cuál llamar: se cambia la vieja.
-- Los nuevos traen valor por omisión: la app que aún no los manda sigue enviando cortes.
drop function public.enviar_corte(uuid, date, numeric, numeric, numeric, numeric, text, text, numeric);

create function public.enviar_corte(
  p_restaurant uuid, p_day date, p_cash numeric, p_cash_tips numeric, p_debit numeric, p_credit numeric,
  p_nota text, p_foto text, p_bebidas numeric default null,
  p_credit_tips numeric default 0, p_debit_tips numeric default 0, p_terminal numeric default null, p_fotos text[] default '{}'
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_slug text;
  v_hoy date;
  v_id uuid;
  v_nota text := nullif(btrim(p_nota), '');
  v_fotos text[] := coalesce(p_fotos, '{}');
  v_carpeta text := p_restaurant::text || '/cortes/' || to_char(p_day, 'YYYY-MM-DD') || '/%';
  v_dif numeric;
begin
  if v_uid is null or not private.jefe_de_sala(p_restaurant) then
    raise exception 'Solo un jefe de sala o el dueño suben el corte';
  end if;
  select r.slug, private.dia_caja(r.id, now()) into v_slug, v_hoy from public.restaurants r where r.id = p_restaurant;
  if p_day is null or p_day not between v_hoy - 7 and v_hoy then
    raise exception 'Ese día no se puede';
  end if;
  if p_cash is null or p_cash_tips is null or p_debit is null or p_credit is null or p_credit_tips is null or p_debit_tips is null
     or least(p_cash, p_cash_tips, p_debit, p_credit, p_credit_tips, p_debit_tips) < 0
     or 'NaN'::numeric = any (array[p_cash, p_cash_tips, p_debit, p_credit, p_credit_tips, p_debit_tips]) then
    raise exception 'Revisa los montos';
  end if;
  if p_terminal is not null and (p_terminal < 0 or p_terminal = 'NaN') then
    raise exception 'Revisa el total de la terminal';
  end if;
  if p_bebidas is not null and (p_bebidas < 0 or p_bebidas = 'NaN' or round(p_bebidas, 2) > round(p_cash, 2) + round(p_debit, 2) + round(p_credit, 2)) then
    raise exception 'La venta de bebidas no puede ser mayor que la venta del día';
  end if;
  if char_length(coalesce(v_nota, '')) > 200 then
    raise exception 'La nota es muy larga';
  end if;
  -- La foto ya está en el bucket, la subió quien envía y es de la carpeta de ese día (como 0025).
  if p_foto is null or p_foto not like v_carpeta
     or not exists (select 1 from storage.objects o
                    where o.bucket_id = 'caja' and o.name = p_foto and o.owner_id = v_uid::text) then
    raise exception 'Falta la foto del corte';
  end if;
  -- Las fotos de más (el ticket de la terminal y otra): mismas reglas que la principal.
  if cardinality(v_fotos) > 2 or p_foto = any (v_fotos) or exists (
       select 1 from unnest(v_fotos) f
       where f is null or f not like v_carpeta
          or not exists (select 1 from storage.objects o
                         where o.bucket_id = 'caja' and o.name = f and o.owner_id = v_uid::text)) then
    raise exception 'Revisa las fotos del corte';
  end if;

  insert into public.cortes (restaurant_id, day, cash, cash_tips, debit, credit, credit_tips, debit_tips, terminal_total,
                             bebidas, nota, foto, fotos, subido_por)
  values (p_restaurant, p_day, round(p_cash, 2), round(p_cash_tips, 2), round(p_debit, 2), round(p_credit, 2),
          round(p_credit_tips, 2), round(p_debit_tips, 2), round(p_terminal, 2),
          round(p_bebidas, 2), v_nota, p_foto, v_fotos, v_uid)
  on conflict (restaurant_id, day) do update
    set cash = excluded.cash, cash_tips = excluded.cash_tips, debit = excluded.debit, credit = excluded.credit,
        credit_tips = excluded.credit_tips, debit_tips = excluded.debit_tips, terminal_total = excluded.terminal_total,
        bebidas = excluded.bebidas,
        nota = excluded.nota, foto = excluded.foto, fotos = excluded.fotos, subido_por = excluded.subido_por, subido_at = now(),
        estado = 'pendiente', motivo = null, revisado_por = null, revisado_at = null
    where public.cortes.estado <> 'aprobado'
  returning id into v_id;
  if v_id is null then
    raise exception 'Ese corte ya fue aprobado';
  end if;

  -- La terminal cobra ventas y propinas con tarjeta: su total debe ser lo que Wansoft dice que entró por tarjeta.
  -- Comprobado con los cortes del 29 nov, 1 dic y 2 dic. Sin total de terminal no se compara.
  v_dif := round(p_terminal, 2) - (round(p_debit, 2) + round(p_credit, 2) + round(p_credit_tips, 2) + round(p_debit_tips, 2));

  -- Cada envío avisa de nuevo (clave con la hora): un corte reenviado vuelve a estar listo.
  perform private.avisar(p_restaurant, m.user_id, 'corte_listo', 'Caja',
      'Corte del ' || private.dia_texto(p_day) || ' listo para aprobar'
        || case when v_dif <> 0
                then '. No cuadra con la terminal: trae $' || to_char(abs(v_dif), 'FM999,999,990.00')
                     || case when v_dif > 0 then ' de más' else ' de menos' end
                else '' end,
      '/' || v_slug || '/caja', 'corte_listo:' || v_id || ':' || extract(epoch from clock_timestamp()), true)
  from public.memberships m
  where m.restaurant_id = p_restaurant and m.role = 'dueno';
  return v_id;
end;
$$;

revoke all on function public.enviar_corte(uuid, date, numeric, numeric, numeric, numeric, text, text, numeric, numeric, numeric, numeric, text[]) from public, anon;
grant execute on function public.enviar_corte(uuid, date, numeric, numeric, numeric, numeric, text, text, numeric, numeric, numeric, numeric, text[]) to authenticated;

-- Al aprobar, la propina con tarjeta pasa a la venta del día. Lo demás, igual que 0049.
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

  insert into public.sales_days (restaurant_id, day, cash, cash_tips, debit, credit, credit_tips, debit_tips, bebidas)
  values (c.restaurant_id, c.day, c.cash, c.cash_tips, c.debit, c.credit, c.credit_tips, c.debit_tips, c.bebidas)
  on conflict (restaurant_id, day) do update
    set cash = excluded.cash, cash_tips = excluded.cash_tips, debit = excluded.debit, credit = excluded.credit,
        credit_tips = excluded.credit_tips, debit_tips = excluded.debit_tips,
        bebidas = case when excluded.bebidas is not null then excluded.bebidas
                       when public.sales_days.bebidas <= excluded.cash + excluded.debit + excluded.credit then public.sales_days.bebidas
                       end;

  update public.cortes set estado = 'aprobado', motivo = null, revisado_por = v_uid, revisado_at = now() where id = c.id;

  select r.slug into v_slug from public.restaurants r where r.id = c.restaurant_id;
  if c.subido_por is not null then
    perform private.avisar(c.restaurant_id, c.subido_por, 'corte_aprobado', 'Caja',
      'Tu corte del ' || private.dia_texto(c.day) || ' fue aprobado',
      '/' || v_slug || '/caja', 'corte_aprobado:' || c.id, true);
  end if;
end;
$$;

-- 3 ----------------------------------------------------------------------------------------------------------
-- Vacío = se usa el cálculo (más delta / tip_delta, los − y +). Con valor, ese es el número de la semana.
alter table public.attendance_adjust
  add column total numeric(4,2) check (total >= 0 and total <= 14),
  add column tip_total numeric(4,2) check (tip_total >= 0 and tip_total <= 28);

-- 4 ----------------------------------------------------------------------------------------------------------
-- actividad_registrar ya anota 'vino_editado' si cambia nombre, bodega, tipo, uva o un precio; el costo no lo veía.
-- Trigger aparte para no tocar esa función; no dispara si ella ya anotó el mismo guardado.
create function private.actividad_vino_costo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
  values (new.restaurant_id, auth.uid(), 'barra', 'vino_editado', left(new.name, 80),
          'costo ' || coalesce('$' || to_char(old.cost, 'FM999,999,990.00'), 'sin dato')
            || ' → ' || coalesce('$' || to_char(new.cost, 'FM999,999,990.00'), 'sin dato'));
  return null;
end;
$$;

create trigger actividad_costo after update of cost on public.wines
  for each row
  when (old.cost is distinct from new.cost
        and (old.name, old.winery, old.color, old.grape, old.bottle_price_override, old.glass_price)
            is not distinct from (new.name, new.winery, new.color, new.grape, new.bottle_price_override, new.glass_price))
  execute function private.actividad_vino_costo();
