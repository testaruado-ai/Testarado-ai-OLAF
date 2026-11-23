-- 0037 actividad (spec 2026-11-22-actividad-resumen-bot-design; aprobada por Alex el 2026-11-22).
-- Registro de qué hizo quién: un trigger AFTER por tabla escribe public.actividad con el actor (auth.uid()).
-- Lo ve el dueño (todo) y los jefes (sus áreas). Nadie escribe directo: solo el trigger (security definer).

create table public.actividad (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  at timestamptz not null default now(),
  actor uuid,          -- null = el sistema (migraciones, tareas programadas)
  area text,           -- cocina, limpieza, barra, sala, loza o null
  tipo text not null,
  objeto text,         -- producto, vino, tarea o persona (recortado a 80)
  detalle text         -- "3 → 1", "$350", "entrada"
);
create index actividad_restaurant_at on public.actividad (restaurant_id, at desc);

revoke all on public.actividad from anon, authenticated;
grant select on public.actividad to authenticated;
alter table public.actividad enable row level security;
create policy actividad_select on public.actividad for select to authenticated using (
  private.has_role(restaurant_id, array['dueno'])
  or exists (
    select 1 from public.memberships m
    where m.restaurant_id = actividad.restaurant_id and m.user_id = (select auth.uid()) and m.role = 'jefe'
      and ((actividad.area is not null and actividad.area = any(m.areas))
           or (actividad.area is null and actividad.actor = (select auth.uid())))
  )
);

-- Número corto: 1.40 → "1.4", 3.00 → "3", 10 → "10".
create function private.num_txt(x numeric) returns text
language sql immutable set search_path = '' as $$
  select case when x is null then '—' else rtrim(to_char(x, 'FM999999990.99'), '.') end
$$;
revoke all on function private.num_txt(numeric) from public, anon, authenticated;

create function private.actividad_registrar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_rest uuid;
  v_area text;
  v_obj text;
  v_cambios text[] := '{}';
  v_actor uuid := auth.uid();
begin
  -- Lo que hace otro trigger (recibir un vino mueve wines.stock) ya quedó registrado por quien lo provocó.
  if pg_trigger_depth() > 1 then
    return null;
  end if;

  case tg_table_name
  when 'inventory_counts' then
    select p.name, p.area into v_obj, v_area from public.products p where p.id = new.product_id;
    insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
    values (new.restaurant_id, v_actor, v_area, 'conteo', left(v_obj, 80), private.num_txt(new.bottles + new.points));

  when 'products' then
    if tg_op = 'INSERT' then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto)
      values (new.restaurant_id, v_actor, new.area, 'producto_nuevo', left(new.name, 80));
    elsif old.active and not new.active then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto)
      values (new.restaurant_id, v_actor, new.area, 'producto_quitado', left(new.name, 80));
    elsif not old.active and new.active then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto)
      values (new.restaurant_id, v_actor, new.area, 'producto_regresado', left(new.name, 80));
    else
      if old.name is distinct from new.name then v_cambios := v_cambios || ('nombre: ' || left(old.name, 40)); end if;
      if old.section is distinct from new.section then v_cambios := v_cambios || ('sección ' || coalesce(old.section, '—') || ' → ' || coalesce(new.section, '—')); end if;
      if old.unit is distinct from new.unit then v_cambios := v_cambios || ('unidad ' || old.unit || ' → ' || new.unit); end if;
      if old.min_qty is distinct from new.min_qty then v_cambios := v_cambios || ('mín ' || private.num_txt(old.min_qty) || ' → ' || private.num_txt(new.min_qty)); end if;
      if old.max_qty is distinct from new.max_qty then v_cambios := v_cambios || ('máx ' || private.num_txt(old.max_qty) || ' → ' || private.num_txt(new.max_qty)); end if;
      if cardinality(v_cambios) > 0 then
        insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
        values (new.restaurant_id, v_actor, new.area, 'producto_editado', left(new.name, 80), left(array_to_string(v_cambios, ', '), 200));
      end if;
    end if;

  when 'wines' then
    if tg_op = 'INSERT' then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto)
      values (new.restaurant_id, v_actor, 'barra', 'vino_nuevo', left(new.name, 80));
    elsif tg_op = 'DELETE' then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto)
      values (old.restaurant_id, v_actor, 'barra', 'vino_quitado', left(old.name, 80));
    else
      if old.stock is distinct from new.stock then
        insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
        values (new.restaurant_id, v_actor, 'barra', 'vino_botellas', left(new.name, 80), private.num_txt(old.stock) || ' → ' || private.num_txt(new.stock));
      end if;
      if old.on_list is distinct from new.on_list then
        insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
        values (new.restaurant_id, v_actor, 'barra', 'vino_carta', left(new.name, 80), case when new.on_list then 'en carta' else 'fuera de carta' end);
      end if;
      if (old.name, old.winery, old.color, old.grape, old.bottle_price_override, old.glass_price)
         is distinct from (new.name, new.winery, new.color, new.grape, new.bottle_price_override, new.glass_price) then
        insert into public.actividad (restaurant_id, actor, area, tipo, objeto)
        values (new.restaurant_id, v_actor, 'barra', 'vino_editado', left(new.name, 80));
      end if;
    end if;

  when 'wine_order_lines' then
    if old.received_at is distinct from new.received_at then
      select w.name into v_obj from public.wines w where w.id = new.wine_id;
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
      values (new.restaurant_id, v_actor, 'barra', case when new.received_at is null then 'vino_no_recibido' else 'vino_recibido' end,
              left(v_obj, 80), private.num_txt(new.qty));
    end if;

  when 'wine_orders' then
    select s.name into v_obj from public.suppliers s where s.id = new.supplier_id;
    insert into public.actividad (restaurant_id, actor, area, tipo, objeto)
    values (new.restaurant_id, v_actor, 'barra', 'pedido_vino', left(coalesce(v_obj, 'Sin proveedor'), 80));

  when 'shortages' then
    select p.name into v_obj from public.products p where p.id = new.product_id;
    v_obj := left(coalesce(v_obj, new.description, 'Faltante'), 80);
    if tg_op = 'INSERT' then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
      values (new.restaurant_id, v_actor, new.area, 'faltante', v_obj, left(new.qty, 40));
    elsif old.status is distinct from new.status and new.status in ('aprobado', 'resuelto') then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto)
      values (new.restaurant_id, v_actor, new.area, case new.status when 'aprobado' then 'faltante_aprobado' else 'faltante_llego' end, v_obj);
    end if;

  when 'task_checks' then
    select t.area, t.texto into v_area, v_obj from public.task_templates t where t.id = new.template_id;
    insert into public.actividad (restaurant_id, actor, area, tipo, objeto)
    values (new.restaurant_id, v_actor, v_area, 'tarea', left(coalesce(new.texto, v_obj), 80));

  when 'task_extras' then
    if tg_op = 'INSERT' then
      select s.name into v_obj from public.staff s where s.id = new.staff_id;
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
      values (new.restaurant_id, v_actor, new.area, 'tarea_extra', left(new.texto, 80), left(v_obj, 40));
    elsif old.done_at is null and new.done_at is not null then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto)
      values (new.restaurant_id, v_actor, new.area, 'tarea_extra_hecha', left(new.texto, 80));
    end if;

  when 'cortes' then
    if tg_op = 'INSERT' or (old.estado is distinct from new.estado and new.estado = 'pendiente') then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
      values (new.restaurant_id, v_actor, 'sala', 'corte_subido', to_char(new.day, 'YYYY-MM-DD'),
              '$' || private.num_txt(new.cash + new.debit + new.credit));
    elsif old.estado is distinct from new.estado then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
      values (new.restaurant_id, v_actor, 'sala', 'corte_' || new.estado, to_char(new.day, 'YYYY-MM-DD'), left(new.motivo, 120));
    end if;

  when 'gastos' then
    insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
    values (new.restaurant_id, v_actor, 'sala', 'gasto', left(new.concepto, 80), '$' || private.num_txt(new.monto));

  when 'attendance_marks' then
    select s.name, s.area into v_obj, v_area from public.staff s where s.id = new.staff_id;
    insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
    values (new.restaurant_id, v_actor, v_area, 'marca', left(v_obj, 80), new.kind);

  when 'order_items' then
    select p.name, p.area into v_obj, v_area from public.products p where p.id = new.product_id;
    if tg_op = 'INSERT' then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
      values (new.restaurant_id, v_actor, v_area, 'pedido_agregado', left(v_obj, 80), private.num_txt(new.qty) || ' ' || new.unit);
    elsif old.status is distinct from new.status and new.status in ('pedido', 'recibido') then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto)
      values (new.restaurant_id, v_actor, v_area, 'pedido_' || new.status, left(v_obj, 80));
    end if;

  when 'tip_deductions' then
    insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
    values (new.restaurant_id, v_actor, null, 'descuento', left(coalesce(new.note, 'Descuento'), 80), '$' || private.num_txt(new.amount));
  end case;
  return null;
end;
$$;
revoke all on function private.actividad_registrar() from public, anon, authenticated;

create trigger actividad after insert on public.inventory_counts for each row execute function private.actividad_registrar();
create trigger actividad after insert or update on public.products for each row execute function private.actividad_registrar();
create trigger actividad after insert or update or delete on public.wines for each row execute function private.actividad_registrar();
create trigger actividad after update of received_at on public.wine_order_lines for each row execute function private.actividad_registrar();
create trigger actividad after insert on public.wine_orders for each row execute function private.actividad_registrar();
create trigger actividad after insert or update of status on public.shortages for each row execute function private.actividad_registrar();
create trigger actividad after insert on public.task_checks for each row execute function private.actividad_registrar();
create trigger actividad after insert or update of done_at on public.task_extras for each row execute function private.actividad_registrar();
create trigger actividad after insert or update of estado on public.cortes for each row execute function private.actividad_registrar();
create trigger actividad after insert on public.gastos for each row execute function private.actividad_registrar();
create trigger actividad after insert on public.attendance_marks for each row execute function private.actividad_registrar();
create trigger actividad after insert or update of status on public.order_items for each row execute function private.actividad_registrar();
create trigger actividad after insert on public.tip_deductions for each row execute function private.actividad_registrar();

-- En vivo para la pantalla Actividad y la tarjeta de Inicio (Realtime respeta la RLS).
alter publication supabase_realtime add table public.actividad;

-- Datos (idempotente): módulo actividad en Olaf.
update public.restaurants set modules = array_append(modules, 'actividad') where slug = 'olaf' and not ('actividad' = any(modules));
