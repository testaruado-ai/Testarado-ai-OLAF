-- 0053: el recibo se firma solo con la firma dibujada (Alex, 1 dic): ya no se escribe el nombre.
-- El recibo ya trae el nombre de la persona y la firma se compara contra su INE (/api/firmas/firmar).
-- signed_name guarda el nombre del personal. p_nombre se queda en la firma de la función para no romper llamadas, y se ignora.
create or replace function public.firmar_recibo(p_id uuid, p_nombre text, p_firma text default null) returns table (signed_at timestamptz, signed_name text)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_staff text;
  v_rid uuid;
  v_firmado timestamptz;
  v_propina_pagada timestamptz;
begin
  select s.name, p.restaurant_id, p.signed_at, p.propina_paid_at into v_staff, v_rid, v_firmado, v_propina_pagada
  from public.week_payments p
  join public.staff s on s.id = p.staff_id and s.restaurant_id = p.restaurant_id
  where p.id = p_id and s.user_id = v_uid
  for update of p;
  if not found then raise exception 'Ese recibo no es tuyo'; end if;
  if v_firmado is not null then raise exception 'Ese recibo ya está firmado'; end if;
  if v_propina_pagada is null then raise exception 'Podrás firmar cuando se pague tu propina'; end if;

  -- La firma ya está en el bucket, en su carpeta y la subió él.
  if p_firma is null or p_firma !~ ('^' || v_rid || '/' || v_uid || '/[0-9a-f-]{36}\.png$')
     or not exists (select 1 from storage.objects o
                    where o.bucket_id = 'firmas' and o.name = p_firma and o.owner_id = v_uid::text) then
    raise exception 'Dibuja tu firma';
  end if;

  return query
  update public.week_payments p
  set signed_at = now(), signed_name = btrim(v_staff), signed_by = v_uid, signed_firma = p_firma,
      signed_user = (select m.username from public.memberships m where m.user_id = v_uid and m.restaurant_id = p.restaurant_id)
  where p.id = p_id
  returning p.signed_at, p.signed_name;
end;
$$;
