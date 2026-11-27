-- 0047 Aviso a quien asignó una tarea extra cuando la marcan hecha (pedido de Alex, 2026-11-27).
-- marcar_extra igual que la definición viva (0031), salvo:
-- - lee también slug y created_by;
-- - si la marca como hecha alguien que no es quien la asignó, le avisa: "Edras hizo: <texto>".
--   Clave 'hecha:<id>': desmarcar y volver a marcar no repite el aviso.

create or replace function public.marcar_extra(p_extra uuid, p_day date, p_hecha boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e record; v_staff uuid; v_area text; v_cambio boolean; v_quien text;
begin
  select x.id, x.restaurant_id, x.staff_id, x.area, x.day, x.texto, x.created_by, r.slug,
         coalesce(r.settings->>'timezone', 'America/Mexico_City') as tz
  into e
  from public.task_extras x
  join public.restaurants r on r.id = x.restaurant_id
  where x.id = p_extra;
  if not found then raise exception 'sin permiso'; end if;
  v_staff := private.persona_asistencia(e.restaurant_id);
  select s.area into v_area from public.staff s where s.id = v_staff;
  if not coalesce(
       private.has_role(e.restaurant_id, array['dueno'])
       or e.staff_id = v_staff
       or (v_area = e.area and (private.has_role(e.restaurant_id, array['jefe'])
                                or private.extra_al_area(e.staff_id, e.day, e.tz, now()))), false) then
    raise exception 'sin permiso';
  end if;
  if p_day is distinct from private.dia_laboral(now(), e.tz) or e.day is distinct from p_day then
    raise exception 'Ya cambió el día. Recarga.';
  end if;
  if p_hecha then
    update public.task_extras x set done_at = now(), done_by = v_staff, done_by_user = (select auth.uid())
    where x.id = e.id and x.done_at is null;
  elsif not p_hecha then
    update public.task_extras x set done_at = null, done_by = null, done_by_user = null
    where x.id = e.id and x.done_at is not null;
  end if;
  v_cambio := found;
  if p_hecha is not null and v_cambio then
    insert into public.task_log (restaurant_id, area, day, accion, texto, extra_id, by_user, by_staff)
    values (e.restaurant_id, e.area, e.day, case when p_hecha then 'marco' else 'desmarco' end, e.texto, e.id,
            (select auth.uid()), v_staff);
  end if;
  -- Nuevo en 0047: aviso a quien la asignó (si no fue él quien la marcó).
  if p_hecha and v_cambio and e.created_by is not null and e.created_by is distinct from (select auth.uid()) then
    v_quien := coalesce(
      (select s.name from public.staff s where s.id = v_staff),
      (select m.display_name from public.memberships m where m.user_id = (select auth.uid()) and m.restaurant_id = e.restaurant_id),
      'Alguien');
    perform private.avisar(e.restaurant_id, e.created_by, 'tarea', 'Tarea hecha', v_quien || ' hizo: ' || e.texto,
      '/' || e.slug || '/tareas?area=' || e.area || '&dia=' || e.day, 'hecha:' || e.id, true);
  end if;
end;
$$;
