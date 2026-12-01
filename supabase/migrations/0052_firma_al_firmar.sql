-- 0052: la firma se compara contra la INE al momento de firmar (Alex, 1 dic), en /api/firmas/firmar con la sesión del empleado.
-- 1. Cada quien lee su propia INE (no la sube ni la borra: eso sigue siendo del dueño, 0048).
-- 2. ine_para_firmar: antes de gastar en IA, los mismos avisos que firmar_recibo y la ruta de su INE de frente.
-- 3. registrar_revision_firma: el empleado deja la revisión de su recibo ya firmado (firma_revisiones es solo del dueño, 0051).

-- 1. INE propia. Ruta <restaurante>/<staff>/<uuid>.jpg. Security definer: el personal no ve la tabla staff.
create function private.ine_propia(p_rid text, p_staff text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s
                 where s.user_id = (select auth.uid())
                   and s.restaurant_id::text = p_rid and s.id::text = p_staff);
$$;
revoke all on function private.ine_propia(text, text) from public, anon;
grant execute on function private.ine_propia(text, text) to authenticated;

create policy ine_select_propia on storage.objects for select to authenticated
  using (bucket_id = 'ine' and private.ine_propia((storage.foldername(name))[1], (storage.foldername(name))[2]));

-- 2. null = no tiene INE de frente.
create function public.ine_para_firmar(p_recibo uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_ine text;
  v_firmado timestamptz;
  v_propina timestamptz;
begin
  select s.ine_frente, p.signed_at, p.propina_paid_at into v_ine, v_firmado, v_propina
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where p.id = p_recibo and s.user_id = (select auth.uid());
  if not found then raise exception 'Ese recibo no es tuyo'; end if;
  if v_firmado is not null then raise exception 'Ese recibo ya está firmado'; end if;
  if v_propina is null then raise exception 'Podrás firmar cuando se pague tu propina'; end if;
  return v_ine;
end;
$$;
revoke all on function public.ine_para_firmar(uuid) from public, anon;
grant execute on function public.ine_para_firmar(uuid) to authenticated;

-- 3. Solo su recibo, ya firmado y sin revisión (una por recibo). modelo null = no se comparó (sin INE o falló la IA).
create function public.registrar_revision_firma(p_recibo uuid, p_resultado text, p_nota text, p_modelo text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rid uuid;
  v_staff uuid;
  v_firmado timestamptz;
  v_nota text := btrim(coalesce(p_nota, ''));
begin
  select p.restaurant_id, p.staff_id, p.signed_at into v_rid, v_staff, v_firmado
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where p.id = p_recibo and s.user_id = (select auth.uid())
  for update of p;
  if not found then raise exception 'Ese recibo no es tuyo'; end if;
  if v_firmado is null then raise exception 'Ese recibo no está firmado'; end if;
  if exists (select 1 from public.firma_revisiones r where r.week_payment_id = p_recibo) then
    raise exception 'Esa firma ya tiene revisión';
  end if;
  if p_resultado is null or p_resultado not in ('se_parece', 'no_se_parece', 'no_se_ve') then
    raise exception 'Resultado inválido';
  end if;
  if char_length(v_nota) not between 1 and 200 then raise exception 'Nota inválida'; end if;

  insert into public.firma_revisiones (week_payment_id, restaurant_id, staff_id, resultado, nota, modelo)
  values (p_recibo, v_rid, v_staff, p_resultado, v_nota, nullif(btrim(p_modelo), ''));
end;
$$;
revoke all on function public.registrar_revision_firma(uuid, text, text, text) from public, anon;
grant execute on function public.registrar_revision_firma(uuid, text, text, text) to authenticated;
