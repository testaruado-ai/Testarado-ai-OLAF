-- 0038 resumen (spec 2026-11-22-actividad-resumen-bot-design; aprobada por Alex el 2026-11-22).
-- 1. public.resumen_bot: caché del párrafo del bot por día y huella de los datos (solo el dueño lee y escribe).
-- 2. Tipo 'resumen_dia' y private.recordatorios_resumen: aviso nocturno al dueño, a la hora del cierre + 30 min
--    (o settings.resumen_hora), en días abiertos; uno por dueño y día.
-- 3. private.recordatorios_extra junta vino + resumen; private.recordatorios_pedido (cuerpo igual) la llama. pg_cron no cambia.

create table public.resumen_bot (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  dia date not null,
  huella text not null check (char_length(huella) between 1 and 128),
  texto text not null check (char_length(texto) between 1 and 600),
  created_at timestamptz not null default now(),
  primary key (restaurant_id, dia, huella)
);
revoke all on public.resumen_bot from anon, authenticated;
grant select on public.resumen_bot to authenticated;
grant insert (restaurant_id, dia, huella, texto) on public.resumen_bot to authenticated;
alter table public.resumen_bot enable row level security;
create policy resumen_bot_select on public.resumen_bot for select to authenticated using (private.has_role(restaurant_id, array['dueno']));
create policy resumen_bot_insert on public.resumen_bot for insert to authenticated with check (private.has_role(restaurant_id, array['dueno']));

alter table public.notificaciones drop constraint notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check check (tipo in (
  'recibo_listo', 'entrada', 'salida', 'marca', 'sin_salida', 'recibo_firmado', 'sin_salida_equipo',
  'pedido_sin_llegar', 'pedido_recordatorio', 'tarea', 'aviso_area', 'tarea_al_area', 'resumen_tareas',
  'corte_listo', 'corte_aprobado', 'corte_rechazado', 'propina_lista', 'vino_sin_llegar', 'resumen_dia'));

-- Devuelve cuántos avisos creó. p_ahora solo para probar con horas fijas.
create function private.recordatorios_resumen(p_ahora timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_local timestamp;
  v_d date;
  v_cierre time;
  v_hora time;
  v_n integer;
  v_total integer := 0;
begin
  for r in
    select x.id, x.slug, x.settings, coalesce(x.settings->>'timezone', 'America/Mexico_City') as tz
    from public.restaurants x
    where 'actividad' = any(x.modules)
  loop
    v_local := p_ahora at time zone r.tz;
    v_d := v_local::date;
    -- closed_weekdays usa isodow (1 = lunes).
    continue when extract(isodow from v_local)::int in
      (select (jsonb_array_elements_text(coalesce(r.settings->'closed_weekdays', '[]'::jsonb)))::int);
    v_cierre := coalesce((r.settings->'asistencia'->>'cierre')::time, time '23:00');
    -- Cierre + 30 min sin pasar de medianoche (si cierran muy tarde, 23:55).
    v_hora := coalesce((r.settings->>'resumen_hora')::time,
                       case when v_cierre > time '23:25' then time '23:55' else v_cierre + interval '30 minutes' end);
    continue when v_local::time < v_hora;

    insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
    select r.id, m.user_id, 'resumen_dia', 'Resumen del día',
      coalesce(nullif(split_part(btrim(coalesce(m.display_name, '')), ' ', 1), ''), 'Hola') || ', ya está tu resumen de hoy.',
      '/' || r.slug || '/actividad?dia=' || v_d,
      'resumen:' || r.id || ':' || v_d, true
    from public.memberships m
    where m.restaurant_id = r.id and m.role = 'dueno'
    on conflict (user_id, clave) do nothing;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;
  return v_total;
end;
$$;
revoke all on function private.recordatorios_resumen(timestamptz) from public, anon, authenticated;

-- Avisos extra de la tarea avisos. Lo siguiente que se agregue solo cambia esta función.
create function private.recordatorios_extra(p_ahora timestamptz default now()) returns integer
language sql security definer set search_path = '' as $$
  select private.recordatorios_vino(p_ahora) + private.recordatorios_resumen(p_ahora)
$$;
revoke all on function private.recordatorios_extra(timestamptz) from public, anon, authenticated;

create or replace function private.recordatorios_pedido(p_ahora timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_local timestamp;
  v_d date;
  v_lunes date;
  v_w date;
  v_n integer;
  v_total integer := 0;
begin
  for r in
    select x.id, x.slug, coalesce(x.settings->>'timezone', 'America/Mexico_City') as tz
    from public.restaurants x
    where 'pedido' = any(x.modules)
  loop
    v_local := p_ahora at time zone r.tz;
    v_d := v_local::date;
    v_lunes := date_trunc('week', v_local)::date;

    -- Sin llegar: productos con renglones Pedido de hace 3 dias o mas, en el pedido de esta semana o la anterior,
    -- que no estan en el pedido de la semana siguiente a la suya (pasados o vueltos a pedir). Un aviso por area y dia.
    if v_local::time >= time '10:00' then
      insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
      select r.id, d.user_id, 'pedido_sin_llegar', 'Pedido',
        initcap(g.area) || ': ' || g.n || case when g.n = 1 then ' producto pedido hace 3 días o más no ha llegado.'
                                               else ' productos pedidos hace 3 días o más no han llegado.' end,
        '/' || r.slug || '/pedido?semana=' || v_lunes,
        'sin_llegar:' || r.id || ':' || g.area || ':' || v_d, true
      from (
        select p.area, count(distinct i.product_id)::int as n
        from public.order_items i
        join public.orders o on o.id = i.order_id and o.restaurant_id = i.restaurant_id
        join public.products p on p.id = i.product_id and p.restaurant_id = i.restaurant_id
        where i.restaurant_id = r.id and i.status = 'pedido'
          and i.updated_at <= p_ahora - interval '3 days'
          and o.week_start in (v_lunes, v_lunes - 7)
          and not exists (select 1 from public.order_items i2
                          join public.orders o2 on o2.id = i2.order_id and o2.restaurant_id = i2.restaurant_id
                          where i2.restaurant_id = i.restaurant_id and i2.product_id = i.product_id
                            and o2.week_start = o.week_start + 7)
        group by p.area
      ) g
      cross join lateral (
        select m.user_id from public.memberships m
        where m.restaurant_id = r.id and m.role = 'jefe' and g.area = any(m.areas)
        union all
        select m.user_id from public.memberships m
        where m.restaurant_id = r.id and m.role = 'dueno'
          and not exists (select 1 from public.memberships j
                          where j.restaurant_id = r.id and j.role = 'jefe' and g.area = any(j.areas))
      ) d
      on conflict (user_id, clave) do nothing;
      get diagnostics v_n = row_count;
      v_total := v_total + v_n;
    end if;

    -- Recordatorio: domingo desde las 17:00, areas Cocina y Limpieza sin renglones en el pedido del lunes siguiente.
    -- Barra no entra: arma su pedido con el conteo. Un aviso por persona.
    if extract(isodow from v_local) = 7 and v_local::time >= time '17:00' then
      v_w := v_d + 1;
      insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
      select r.id, u.user_id, 'pedido_recordatorio', 'Pedido',
        case when bool_and(u.hist >= 4)
             then 'Tu pedido sugerido de ' || string_agg(initcap(u.area), ' y ' order by u.area) || ' está listo para revisar.'
             else 'Falta tu pedido de ' || string_agg(initcap(u.area), ' y ' order by u.area) || ' para ' || private.semana_texto(v_w) || '.' end,
        '/' || r.slug || '/pedido?semana=' || v_w,
        'recordar_pedido:' || r.id || ':' || v_w, true
      from (
        select f.area, d.user_id,
          (select count(distinct o.id) from public.orders o
           join public.order_items i on i.order_id = o.id and i.restaurant_id = o.restaurant_id and i.from_week is null
           join public.products p on p.id = i.product_id and p.restaurant_id = i.restaurant_id
           where o.restaurant_id = r.id and p.area = f.area
             and o.week_start between v_w - 56 and v_w - 7) as hist
        from (values ('cocina'), ('limpieza')) f (area)
        cross join lateral (
          select m.user_id from public.memberships m
          where m.restaurant_id = r.id and m.role = 'jefe' and f.area = any(m.areas)
          union all
          select m.user_id from public.memberships m
          where m.restaurant_id = r.id and m.role = 'dueno'
            and not exists (select 1 from public.memberships j
                            where j.restaurant_id = r.id and j.role = 'jefe' and f.area = any(j.areas))
        ) d
        where not exists (select 1 from public.orders o2
                          join public.order_items i2 on i2.order_id = o2.id and i2.restaurant_id = o2.restaurant_id
                          join public.products p2 on p2.id = i2.product_id and p2.restaurant_id = i2.restaurant_id
                          where o2.restaurant_id = r.id and o2.week_start = v_w and p2.area = f.area)
      ) u
      group by u.user_id
      on conflict (user_id, clave) do nothing;
      get diagnostics v_n = row_count;
      v_total := v_total + v_n;
    end if;
  end loop;
  -- 0038: avisos extra (vino sin llegar, resumen del día) en la misma tarea avisos; pg_cron no cambia.
  v_total := v_total + private.recordatorios_extra(p_ahora);
  return v_total;
end;
$$;

revoke all on function private.recordatorios_pedido(timestamptz) from public, anon, authenticated;
