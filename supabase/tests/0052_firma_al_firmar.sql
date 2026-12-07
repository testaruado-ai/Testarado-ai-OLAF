-- Desde 0063 la nómina se firma sin esperar la propina: los casos de "Podrás firmar cuando se pague tu propina" ya no aplican.
-- Prueba de 0052. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, después de aplicar 0052.
-- Usuarios de 'olaf': andres (dueño), edras (personal, staff 'Edraz'), alma (personal).
-- 1. Edras lee su INE y no la de otro; Alma no lee la de Edras; Edras no la sube ni la borra.
-- 2. ine_para_firmar: la ruta de su INE (null sin INE) o los mismos avisos que firmar_recibo.
-- 3. registrar_revision_firma: solo su recibo, ya firmado, una vez, con resultado y nota válidos; el dueño la ve.
do $$
declare
  rid uuid; andres uuid; edras uuid; edras_staff uuid; otro_staff uuid; alma uuid;
  ine text; ajena text; firma text; rec uuid; n int; r record;
begin
  select id into rid from public.restaurants where slug = 'olaf';
  select user_id into andres from public.memberships where restaurant_id = rid and username = 'andres';
  select user_id into alma from public.memberships where restaurant_id = rid and username = 'alma';
  select s.id, s.user_id into edras_staff, edras from public.staff s where s.restaurant_id = rid and s.name = 'Edraz' and s.active;
  select s.id into otro_staff from public.staff s where s.restaurant_id = rid and s.id <> edras_staff limit 1;
  if (rid is not null and andres is not null and edras is not null and alma is not null and otro_staff is not null) is not true then
    raise exception 'faltan datos demo';
  end if;

  -- INE de Edraz y de otra persona; recibo de prueba de Edraz (semana vieja) con la propina pagada y su firma subida.
  ine := rid || '/' || edras_staff || '/' || gen_random_uuid() || '.jpg';
  ajena := rid || '/' || otro_staff || '/' || gen_random_uuid() || '.jpg';
  insert into storage.objects (bucket_id, name, owner_id) values ('ine', ine, andres::text), ('ine', ajena, andres::text);
  update public.staff set ine_frente = ine where id = edras_staff;
  delete from public.week_payments where restaurant_id = rid and staff_id = edras_staff and week = date '2026-01-05';
  insert into public.week_payments (restaurant_id, staff_id, week, dias, puntos, nomina, propina, sueldo_mensual, pago_fijo, propina_paid_at)
  values (rid, edras_staff, date '2026-01-05', 6, 6, 3000, 500, 14000, false, now())
  returning id into rec;
  firma := rid || '/' || edras || '/' || gen_random_uuid() || '.png';
  insert into storage.objects (bucket_id, name, owner_id) values ('firmas', firma, edras::text);

  -- 1. INE: Edras lee la suya y no la ajena; no sube ni borra.
  perform set_config('request.jwt.claims', json_build_object('sub', edras, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from storage.objects where bucket_id = 'ine' and name = ine;
  if n <> 1 then raise exception 'Edras no ve su INE'; end if;
  select count(*) into n from storage.objects where bucket_id = 'ine' and name = ajena;
  if n <> 0 then raise exception 'Edras ve la INE de otra persona'; end if;
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('ine', rid || '/' || edras_staff || '/b.jpg', edras::text);
    raise exception 'el personal subió su INE';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from storage.objects where bucket_id = 'ine' and name = ine;
  exception when others then null; -- la RLS no lo deja (o storage prohíbe borrar directo): se revisa abajo
  end;
  reset role;
  if not exists (select 1 from storage.objects where bucket_id = 'ine' and name = ine) then
    raise exception 'el personal borró su INE';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from storage.objects where bucket_id = 'ine' and name = ine;
  if n <> 0 then raise exception 'Alma ve la INE de Edras'; end if;
  -- 2. Recibo ajeno.
  begin
    perform public.ine_para_firmar(rec);
    raise exception 'ine_para_firmar con recibo ajeno';
  exception when raise_exception then
    if sqlerrm <> 'Ese recibo no es tuyo' then raise; end if;
  end;
  reset role;

  -- 2. Edras: su INE; sin INE, null; sin propina, el aviso de firmar_recibo.
  perform set_config('request.jwt.claims', json_build_object('sub', edras, 'role', 'authenticated')::text, true);
  set local role authenticated;
  if public.ine_para_firmar(rec) is distinct from ine then raise exception 'ine_para_firmar no dio su INE'; end if;
  reset role;
  update public.staff set ine_frente = null where id = edras_staff;
  update public.week_payments set propina_paid_at = null where id = rec;
  set local role authenticated;
  begin
    perform public.ine_para_firmar(rec);
    raise exception 'ine_para_firmar sin propina pagada';
  exception when raise_exception then
    if sqlerrm <> 'Podrás firmar cuando se pague tu propina' then raise; end if;
  end;
  reset role;
  update public.week_payments set propina_paid_at = now() where id = rec;
  set local role authenticated;
  if public.ine_para_firmar(rec) is not null then raise exception 'sin INE debía dar null'; end if;

  -- 3. Antes de firmar no se registra; después sí, una vez.
  begin
    perform public.registrar_revision_firma(rec, 'se_parece', 'Coincide', 'claude-sonnet-5-5');
    raise exception 'registró sin firmar';
  exception when raise_exception then
    if sqlerrm <> 'Ese recibo no está firmado' then raise; end if;
  end;
  perform public.firmar_recibo(rec, 'Edraz Prueba', firma);
  begin
    perform public.ine_para_firmar(rec);
    raise exception 'ine_para_firmar con recibo firmado';
  exception when raise_exception then
    if sqlerrm <> 'Ese recibo ya está firmado' then raise; end if;
  end;
  begin
    perform public.registrar_revision_firma(rec, 'tal_vez', 'x', null);
    raise exception 'registró un resultado inválido';
  exception when raise_exception then
    if sqlerrm <> 'Resultado inválido' then raise; end if;
  end;
  begin
    perform public.registrar_revision_firma(rec, 'se_parece', '   ', null);
    raise exception 'registró una nota vacía';
  exception when raise_exception then
    if sqlerrm <> 'Nota inválida' then raise; end if;
  end;
  begin
    perform public.registrar_revision_firma(rec, 'se_parece', repeat('x', 201), null);
    raise exception 'registró una nota larga';
  exception when raise_exception then
    if sqlerrm <> 'Nota inválida' then raise; end if;
  end;
  perform public.registrar_revision_firma(rec, 'no_se_parece', 'No coincide (3 intentos)', 'claude-sonnet-5-5');
  begin
    perform public.registrar_revision_firma(rec, 'se_parece', 'Coincide', 'claude-sonnet-5-5');
    raise exception 'registró dos veces';
  exception when raise_exception then
    if sqlerrm <> 'Esa firma ya tiene revisión' then raise; end if;
  end;
  select count(*) into n from public.firma_revisiones where week_payment_id = rec;
  if n <> 0 then raise exception 'el personal ve la revisión'; end if;
  reset role;

  -- Alma no registra en el recibo de Edras.
  perform set_config('request.jwt.claims', json_build_object('sub', alma, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.registrar_revision_firma(rec, 'se_parece', 'Coincide', null);
    raise exception 'Alma registró en recibo ajeno';
  exception when raise_exception then
    if sqlerrm <> 'Ese recibo no es tuyo' then raise; end if;
  end;
  reset role;

  -- El dueño ve la revisión, con la persona y el restaurante del recibo.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select resultado, nota, modelo, staff_id, restaurant_id into r from public.firma_revisiones where week_payment_id = rec;
  if r.resultado is distinct from 'no_se_parece' or r.nota is distinct from 'No coincide (3 intentos)'
     or r.modelo is not null or r.staff_id is distinct from edras_staff or r.restaurant_id is distinct from rid then
    raise exception 'el dueño no ve la revisión correcta';
  end if;
  reset role;

  raise exception 'OK: 0052 INE propia, ine_para_firmar y registrar_revision_firma';
end;
$$;
