-- 0062 Taru recuerda los cortes por aprobar (aprobada por Alex el 2026-12-06; spec 2026-12-06-taru-recuerda-cortes-design).
-- 1. Tipo de aviso 'cortes_por_aprobar'.
-- 2. private.recordatorios_cortes: desde las 12:00 locales (o settings.aprobar_hora), en días abiertos, un aviso por dueño
--    y día mientras queden cortes pendientes. Lo firma Taru (título 'Taru': el teléfono le pone su cara) y abre Caja.
-- 3. private.recordatorios_extra lo suma. pg_cron no cambia.
-- 4. enviar_corte: el aviso corte_listo también lo firma Taru, con texto nuevo. Lo demás, igual que 0055
--    (create or replace con la misma firma: conserva sus permisos).

alter table public.notificaciones drop constraint notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check check (tipo in (
  'recibo_listo', 'entrada', 'salida', 'marca', 'sin_salida', 'recibo_firmado', 'sin_salida_equipo',
  'pedido_sin_llegar', 'pedido_recordatorio', 'tarea', 'aviso_area', 'tarea_al_area', 'resumen_tareas',
  'corte_listo', 'corte_aprobado', 'corte_rechazado', 'propina_lista', 'vino_sin_llegar', 'resumen_dia',
  'reporte_semana', 'cortes_por_aprobar'));

-- Devuelve cuántos avisos creó. p_ahora solo para probar con horas fijas.
create function private.recordatorios_cortes(p_ahora timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_local timestamp;
  v_hora time;
  v_cuantos integer;
  v_dias text;
  v_n integer;
  v_total integer := 0;
begin
  for r in
    select x.id, x.slug, x.settings, coalesce(x.settings->>'timezone', 'America/Mexico_City') as tz
    from public.restaurants x
    where 'caja' = any(x.modules)
  loop
    v_local := p_ahora at time zone r.tz;
    -- closed_weekdays usa isodow (1 = lunes).
    continue when extract(isodow from v_local)::int in
      (select (jsonb_array_elements_text(coalesce(r.settings->'closed_weekdays', '[]'::jsonb)))::int);
    -- aprobar_hora válida manda; si no, 12:00 (un valor mal escrito no debe tumbar el cron, como resumen_hora en 0041).
    v_hora := case when r.settings->>'aprobar_hora' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then (r.settings->>'aprobar_hora')::time
                   else time '12:00' end;
    continue when v_local::time < v_hora;

    -- Solo cuentan los que ya esperaban a la hora del recordatorio: el que suben esa noche ya trae su aviso (corte_listo) y entra mañana.
    select count(*), string_agg(private.dia_texto(c.day), ', ' order by c.day) into v_cuantos, v_dias
    from public.cortes c
    where c.restaurant_id = r.id and c.estado = 'pendiente'
      and c.subido_at < (v_local::date + v_hora) at time zone r.tz;
    continue when v_cuantos = 0;

    -- Con 4 o más solo dice cuántos, para que el aviso no se corte. La clave con la fecha local: uno por día.
    insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
    select r.id, m.user_id, 'cortes_por_aprobar', 'Taru',
      case when v_cuantos = 1 then 'Te falta aprobar el corte del ' || v_dias || '.'
           when v_cuantos <= 3 then 'Te falta aprobar ' || v_cuantos || ' cortes: ' || v_dias || '.'
           else 'Te falta aprobar ' || v_cuantos || ' cortes.' end,
      '/' || r.slug || '/caja',
      'cortes_por_aprobar:' || r.id || ':' || v_local::date, true
    from public.memberships m
    where m.restaurant_id = r.id and m.role = 'dueno'
    on conflict (user_id, clave) do nothing;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;
  return v_total;
end;
$$;
revoke all on function private.recordatorios_cortes(timestamptz) from public, anon, authenticated;

create or replace function private.recordatorios_extra(p_ahora timestamptz default now()) returns integer
language sql security definer set search_path = '' as $$
  select private.recordatorios_vino(p_ahora) + private.recordatorios_resumen(p_ahora) + private.recordatorios_reporte(p_ahora)
    + private.recordatorios_cortes(p_ahora)
$$;
revoke all on function private.recordatorios_extra(timestamptz) from public, anon, authenticated;

create or replace function public.enviar_corte(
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
  perform private.avisar(p_restaurant, m.user_id, 'corte_listo', 'Taru',
      'Subieron el corte del ' || private.dia_texto(p_day) || '. Está listo para que lo apruebes.'
        || case when v_dif <> 0
                then ' No cuadra con la terminal: trae $' || to_char(abs(v_dif), 'FM999,999,990.00')
                     || case when v_dif > 0 then ' de más' else ' de menos' end || '.'
                else '' end,
      '/' || v_slug || '/caja', 'corte_listo:' || v_id || ':' || extract(epoch from clock_timestamp()), true)
  from public.memberships m
  where m.restaurant_id = p_restaurant and m.role = 'dueno';
  return v_id;
end;
$$;
