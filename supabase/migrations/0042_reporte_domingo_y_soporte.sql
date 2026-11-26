-- 0042 aviso del reporte semanal y Soporte sin avisos (aprobada por Alex el 2026-11-23).
-- 1. Las cuentas en settings.sin_asistente (Soporte) no reciben ningún aviso: un trigger los descarta antes de guardarlos,
--    venga de la función que venga (sin salida del equipo, pedido, tareas, caja, vino, resumen).
-- 2. Tipo 'reporte_semana' y private.recordatorios_reporte: el domingo a las 19:00 locales (cuando cierra el reporte
--    de Finanzas; el lunes descansan y la semana empieza el martes) llega un aviso por dueño y semana.
-- 3. private.recordatorios_extra suma el reporte. pg_cron no cambia.

create function private.sin_avisos_soporte() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.restaurants r
             where r.id = new.restaurant_id and coalesce(r.settings->'sin_asistente', '[]'::jsonb) ? new.user_id::text) then
    return null; -- no se guarda: tampoco sale el push
  end if;
  return new;
end;
$$;
revoke all on function private.sin_avisos_soporte() from public, anon, authenticated;

create trigger notificaciones_sin_soporte before insert on public.notificaciones
  for each row execute function private.sin_avisos_soporte();

alter table public.notificaciones drop constraint notificaciones_tipo_check;
alter table public.notificaciones add constraint notificaciones_tipo_check check (tipo in (
  'recibo_listo', 'entrada', 'salida', 'marca', 'sin_salida', 'recibo_firmado', 'sin_salida_equipo',
  'pedido_sin_llegar', 'pedido_recordatorio', 'tarea', 'aviso_area', 'tarea_al_area', 'resumen_tareas',
  'corte_listo', 'corte_aprobado', 'corte_rechazado', 'propina_lista', 'vino_sin_llegar', 'resumen_dia',
  'reporte_semana'));

-- Devuelve cuántos avisos creó. p_ahora solo para probar con horas fijas.
create function private.recordatorios_reporte(p_ahora timestamptz default now()) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_local timestamp;
  v_lunes date;
  v_n integer;
  v_total integer := 0;
begin
  for r in
    select x.id, x.slug, coalesce(x.settings->>'timezone', 'America/Mexico_City') as tz
    from public.restaurants x
    where 'finanzas' = any(x.modules)
  loop
    v_local := p_ahora at time zone r.tz;
    -- Solo el domingo desde las 19:00 (isodow 7); la clave evita que se repita en la misma semana.
    continue when extract(isodow from v_local)::int <> 7 or v_local::time < time '19:00';
    v_lunes := v_local::date - 6;

    insert into public.notificaciones (restaurant_id, user_id, tipo, titulo, cuerpo, url, clave, push)
    select r.id, m.user_id, 'reporte_semana', 'Reporte de la semana',
      coalesce(nullif(split_part(btrim(coalesce(m.display_name, '')), ' ', 1), ''), 'Hola') || ', ya cerró el reporte de la semana.',
      '/' || r.slug || '/finanzas?semana=' || v_lunes || '&seccion=reporte',
      'reporte:' || r.id || ':' || v_lunes, true
    from public.memberships m
    where m.restaurant_id = r.id and m.role = 'dueno'
    on conflict (user_id, clave) do nothing;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
  end loop;
  return v_total;
end;
$$;
revoke all on function private.recordatorios_reporte(timestamptz) from public, anon, authenticated;

create or replace function private.recordatorios_extra(p_ahora timestamptz default now()) returns integer
language sql security definer set search_path = '' as $$
  select private.recordatorios_vino(p_ahora) + private.recordatorios_resumen(p_ahora) + private.recordatorios_reporte(p_ahora)
$$;
revoke all on function private.recordatorios_extra(timestamptz) from public, anon, authenticated;
