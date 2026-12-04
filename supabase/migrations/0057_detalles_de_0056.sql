-- 0057: tres detalles que dejó la revisión de 0056.

-- 1. Firma sin INE cargada: no hay contra qué comparar, así que el resultado es siempre "no_se_ve / Falta su INE"
--    (lo mismo que ya manda la app). Con una llamada directa el empleado podía escribirse "se_parece", y sin INE
--    nadie lo volvía a revisar hasta que la subieran.
create or replace function public.registrar_revision_firma(p_recibo uuid, p_resultado text, p_nota text, p_modelo text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rid uuid;
  v_staff uuid;
  v_firmado timestamptz;
  v_ine text;
  v_resultado text := p_resultado;
  v_nota text := btrim(coalesce(p_nota, ''));
begin
  select p.restaurant_id, p.staff_id, p.signed_at, s.ine_frente into v_rid, v_staff, v_firmado, v_ine
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where p.id = p_recibo and s.user_id = (select auth.uid())
  for update of p;
  if not found then raise exception 'Ese recibo no es tuyo'; end if;
  if v_firmado is null then raise exception 'Ese recibo no está firmado'; end if;
  if exists (select 1 from public.firma_revisiones r where r.week_payment_id = p_recibo) then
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

  insert into public.firma_revisiones (week_payment_id, restaurant_id, staff_id, resultado, nota, modelo)
  values (p_recibo, v_rid, v_staff, v_resultado, v_nota, null);
end;
$$;

-- 2. Tarea extra que cambia de área: también se avisa al área que la pierde. Siempre en orden alfabético, para que
--    dos cambios cruzados no se esperen uno al otro.
create or replace function private.pulso_tareas() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_area text;
  v_antes text;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_table_name = 'task_checks' then
    select t.area into v_area from public.task_templates t where t.id = r.template_id;
  else
    v_area := r.area;
    if tg_op = 'UPDATE' and old.area is distinct from new.area then v_antes := old.area; end if;
  end if;
  if v_antes is not null and v_antes < v_area then perform private.pulso(r.restaurant_id, 'tareas', v_antes); end if;
  if v_area is not null then perform private.pulso(r.restaurant_id, 'tareas', v_area); end if;
  if v_antes is not null and v_antes > v_area then perform private.pulso(r.restaurant_id, 'tareas', v_antes); end if;
  return null;
end;
$$;

-- 3. En week_payments la señal de Finanzas (una sola fila, compartida) va antes que la de nómina (una por persona):
--    los triggers corren por orden de nombre. Así un pago de varias personas y una firma al mismo tiempo toman
--    primero la misma fila y no se bloquean entre sí.
alter trigger week_payments_pulso on public.week_payments rename to week_payments_pulso_nomina;
