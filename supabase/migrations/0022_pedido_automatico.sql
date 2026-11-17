-- 0022 pedido automatico, base (aprobada por Alex el 2026-11-16, con el cambio a la tarea programada avisos).
-- 1. order_items.from_week: semana del pedido original de donde se copio un renglon que no llego (vacia = renglon normal).
-- 2. notificaciones.tipo acepta pedido_sin_llegar y pedido_recordatorio.
-- 3. private.recordatorios_pedido: "sin llegar" (desde las 10:00, uno por area y dia) y recordatorio del domingo (desde las 17:00, uno por persona).
-- 4. La tarea avisos de 0017 tambien llama a recordatorios_pedido.

alter table public.order_items add column from_week date;

alter table public.notificaciones drop constraint notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check check (tipo in (
  'recibo_listo', 'entrada', 'salida', 'marca', 'sin_salida', 'recibo_firmado', 'sin_salida_equipo',
  'pedido_sin_llegar', 'pedido_recordatorio'));

-- Devuelve cuantos avisos creo. p_ahora solo para probar con horas fijas; la tarea programada usa now().
create function private.recordatorios_pedido(p_ahora timestamptz default now()) returns integer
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

    -- Sin llegar: renglones Pedido de hace 3 dias o mas, en el pedido de esta semana o la anterior,
    -- que no se pasaron a otra semana (un renglon con from_week = su semana). Un aviso por area y dia.
    if v_local::time >= time '10:00' then
      insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
      select r.id, d.user_id, 'pedido_sin_llegar', 'Pedido',
        initcap(g.area) || ': ' || g.n || case when g.n = 1 then ' producto pedido hace 3 días o más no ha llegado.'
                                               else ' productos pedidos hace 3 días o más no han llegado.' end,
        '/' || r.slug || '/pedido?semana=' || v_lunes,
        'sin_llegar:' || r.id || ':' || g.area || ':' || v_d, true
      from (
        select p.area, count(*)::int as n
        from public.order_items i
        join public.orders o on o.id = i.order_id and o.restaurant_id = i.restaurant_id
        join public.products p on p.id = i.product_id and p.restaurant_id = i.restaurant_id
        where i.restaurant_id = r.id and i.status = 'pedido'
          and i.updated_at <= p_ahora - interval '3 days'
          and o.week_start in (v_lunes, v_lunes - 7)
          and not exists (select 1 from public.order_items i2
                          where i2.restaurant_id = i.restaurant_id and i2.product_id = i.product_id
                            and i2.from_week = o.week_start)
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
  return v_total;
end;
$$;

revoke all on function private.recordatorios_pedido(timestamptz) from public, anon, authenticated;

-- La tarea avisos (0017) suma recordatorios_pedido. Idempotente: si ya existe, se reemplaza.
select cron.unschedule(j.jobid) from cron.job j where j.jobname = 'avisos';
select cron.schedule('avisos', '*/5 * * * *', $$ select private.recordatorios(); select private.recordatorios_pedido(); select private.enviar_avisos(); $$);
