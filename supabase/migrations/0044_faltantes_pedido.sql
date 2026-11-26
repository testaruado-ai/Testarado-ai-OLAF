-- 0044 Faltantes: etapa "Pedido, por llegar" entre "Por comprar" (aprobado) y "Ya llegó" (resuelto).
-- Junta con Stephano del 2026-11-25: hoy no hay dónde marcar "ya lo pedí, no ha llegado"; Andrés lo lleva a mano en su celular.
-- Actividad registra el paso nuevo como faltante_pedido. Lo demás de actividad_registrar queda igual que en 0040.

alter table public.shortages drop constraint shortages_status_check;
alter table public.shortages add constraint shortages_status_check
  check (status in ('capturado', 'aprobado', 'pedido', 'resuelto'));

create or replace function private.actividad_registrar() returns trigger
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
    elsif old.status is distinct from new.status and new.status in ('aprobado', 'pedido', 'resuelto') then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto)
      values (new.restaurant_id, v_actor, new.area, case new.status when 'aprobado' then 'faltante_aprobado' when 'pedido' then 'faltante_pedido' else 'faltante_llego' end, v_obj);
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
    if tg_op = 'INSERT' or (new.estado = 'pendiente'
                            and (old.estado is distinct from new.estado or old.subido_at is distinct from new.subido_at)) then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
      values (new.restaurant_id, v_actor, 'sala', 'corte_subido', to_char(new.day, 'YYYY-MM-DD'),
              private.dinero_txt(new.cash + new.debit + new.credit));
    elsif old.estado is distinct from new.estado then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
      values (new.restaurant_id, v_actor, 'sala', 'corte_' || new.estado, to_char(new.day, 'YYYY-MM-DD'), left(new.motivo, 120));
    end if;

  when 'gastos' then
    if tg_op = 'DELETE' then
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
      values (old.restaurant_id, v_actor, case when old.origen = 'tarjeta' then 'sala' end, 'gasto_borrado',
              left(old.concepto, 80), private.dinero_txt(old.monto));
    else
      insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
      values (new.restaurant_id, v_actor, case when new.origen = 'tarjeta' then 'sala' end, 'gasto',
              left(new.concepto, 80), private.dinero_txt(new.monto));
    end if;

  when 'attendance_marks' then
    select s.name into v_obj from public.staff s where s.id = new.staff_id;
    insert into public.actividad (restaurant_id, actor, area, tipo, objeto, detalle)
    values (new.restaurant_id, v_actor, null, 'marca', left(v_obj, 80), new.kind);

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
    values (new.restaurant_id, v_actor, null, 'descuento', left(coalesce(new.note, 'Descuento'), 80), private.dinero_txt(new.amount));
  end case;
  return null;
end;
$$;

revoke all on function private.actividad_registrar() from public, anon, authenticated;
