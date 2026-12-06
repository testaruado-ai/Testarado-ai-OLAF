-- Prueba de 0062. Corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Antes de aplicar: 0062 y este bloque van juntos dentro de un solo do, o entre begin y rollback. Pegar 0062 arriba en un
-- cliente con autocommit la APLICA de verdad y solo se deshace el do. Después de aplicar: correr solo este bloque.
-- Horas fijas en Olaf: lunes 7 dic 2026 (cerrado) a jueves 17. Los cortes de prueba van en enero de 2025, donde no hay reales.
-- 1-7. private.recordatorios_cortes: sin pendientes, antes de las 12:00, lunes, aviso de Taru, uno por día (fecha local),
--      lista en orden, rechazado no cuenta, con 4 solo el número.
-- 8. recordatorios_extra lo suma.
-- 11. El corte subido después de la hora del recordatorio no cuenta ese día; entra el siguiente día abierto.
-- 12. settings.aprobar_hora: "15:00" mueve la hora; "12h" (mal escrita) no truena y vale 12:00.
-- 9. enviar_corte: el aviso corte_listo lo firma Taru, con y sin descuadre de terminal.
-- 10. anon y authenticated no pueden ejecutar private.recordatorios_cortes.
do $$
declare
  rid uuid; tz text; hoy date; dueno uuid; maria uuid; n int; a public.notificaciones; t text;
  d1 date := '2025-01-07'; d2 date := '2025-01-08'; dc date; foto text; c uuid;
  resumen text := '';
begin
  select id, coalesce(settings->>'timezone', 'America/Mexico_City'), private.dia_caja(id, now()) into rid, tz, hoy
  from public.restaurants where slug = 'olaf';
  -- Un dueño que no sea Soporte (a Soporte el trigger de 0042 no le guarda avisos).
  select m.user_id into dueno from public.memberships m join public.restaurants x on x.id = m.restaurant_id
  where m.restaurant_id = rid and m.role = 'dueno' and not (coalesce(x.settings->'sin_asistente', '[]'::jsonb) ? m.user_id::text)
  limit 1;
  select user_id into maria from public.memberships where restaurant_id = rid and username = 'maria';
  if (rid is not null and dueno is not null and maria is not null) is not true then raise exception 'faltan datos demo'; end if;
  -- Todos en aprobado, no solo los de Olaf: la función recorre todo restaurante con caja y aquí se mira lo que devuelve.
  update public.cortes set estado = 'aprobado' where estado <> 'aprobado';
  -- Ya aplicada, el cron real pudo crear las claves de estos días: se borran (se deshace al final).
  delete from public.notificaciones where tipo = 'cortes_por_aprobar';

  -- 1
  n := private.recordatorios_cortes((date '2026-12-08' + time '13:00') at time zone tz);
  if n <> 0 then raise exception '1. sin pendientes creó %', n; end if;
  resumen := resumen || 'sin pendientes ok; ';

  -- 2
  insert into public.cortes (restaurant_id, day, cash, cash_tips, debit, credit, foto, subido_at)
  values (rid, d2, 0, 0, 0, 0, 'prueba', timestamptz '2025-01-10 12:00+00');
  n := private.recordatorios_cortes((date '2026-12-08' + time '11:59') at time zone tz);
  if n <> 0 then raise exception '2. martes 11:59 creó %', n; end if;
  n := private.recordatorios_cortes((date '2026-12-07' + time '13:00') at time zone tz);
  if n <> 0 then raise exception '2. lunes creó %', n; end if;
  resumen := resumen || 'antes de las 12 y lunes ok; ';

  -- 3
  n := private.recordatorios_cortes((date '2026-12-08' + time '12:00') at time zone tz);
  select * into a from public.notificaciones where user_id = dueno and clave = 'cortes_por_aprobar:' || rid || ':' || date '2026-12-08';
  if n < 1 or (a.tipo, a.titulo, a.push, a.url, a.cuerpo) is distinct from
     ('cortes_por_aprobar', 'Taru', true, '/olaf/caja', 'Te falta aprobar el corte del ' || private.dia_texto(d2) || '.') then
    raise exception '3. martes 12:00 (%): % % % % %', n, a.tipo, a.titulo, a.push, a.url, a.cuerpo;
  end if;
  resumen := resumen || 'aviso de Taru ok; ';

  -- 4
  n := private.recordatorios_cortes((date '2026-12-08' + time '12:05') at time zone tz);
  if n <> 0 then raise exception '4. se repitió el mismo día: %', n; end if;
  -- 19:00 locales ya es otro día en UTC: la clave usa la fecha local.
  n := private.recordatorios_cortes((date '2026-12-08' + time '19:00') at time zone tz);
  if n <> 0 then raise exception '4. se repitió a las 19:00: %', n; end if;
  resumen := resumen || 'uno por día ok; ';

  -- 5: d1 entra después de d2 pero va primero.
  insert into public.cortes (restaurant_id, day, cash, cash_tips, debit, credit, foto, subido_at)
  values (rid, d1, 0, 0, 0, 0, 'prueba', timestamptz '2025-01-10 12:00+00');
  perform private.recordatorios_cortes((date '2026-12-09' + time '12:00') at time zone tz);
  select cuerpo into t from public.notificaciones where user_id = dueno and clave = 'cortes_por_aprobar:' || rid || ':' || date '2026-12-09';
  if t is distinct from 'Te falta aprobar 2 cortes: ' || private.dia_texto(d1) || ', ' || private.dia_texto(d2) || '.' then
    raise exception '5. miércoles: %', t;
  end if;
  resumen := resumen || 'dos en orden ok; ';

  -- 6
  update public.cortes set estado = 'rechazado' where restaurant_id = rid and day = d1;
  perform private.recordatorios_cortes((date '2026-12-10' + time '12:00') at time zone tz);
  select cuerpo into t from public.notificaciones where user_id = dueno and clave = 'cortes_por_aprobar:' || rid || ':' || date '2026-12-10';
  if t is distinct from 'Te falta aprobar el corte del ' || private.dia_texto(d2) || '.' then raise exception '6. jueves: %', t; end if;
  resumen := resumen || 'rechazado no cuenta ok; ';

  -- 7: d2 y tres días viejos; d1 sigue rechazado (si contara, diría 5).
  insert into public.cortes (restaurant_id, day, cash, cash_tips, debit, credit, foto, subido_at)
  values (rid, '2025-01-01', 0, 0, 0, 0, 'prueba', timestamptz '2025-01-10 12:00+00'),
         (rid, '2025-01-02', 0, 0, 0, 0, 'prueba', timestamptz '2025-01-10 12:00+00'),
         (rid, '2025-01-03', 0, 0, 0, 0, 'prueba', timestamptz '2025-01-10 12:00+00');
  perform private.recordatorios_cortes((date '2026-12-11' + time '12:00') at time zone tz);
  select cuerpo into t from public.notificaciones where user_id = dueno and clave = 'cortes_por_aprobar:' || rid || ':' || date '2026-12-11';
  if t is distinct from 'Te falta aprobar 4 cortes.' then raise exception '7. viernes: %', t; end if;
  resumen := resumen || 'cuatro solo el número ok; ';

  -- 8
  perform private.recordatorios_extra((date '2026-12-12' + time '12:00') at time zone tz);
  select cuerpo into t from public.notificaciones where user_id = dueno and clave = 'cortes_por_aprobar:' || rid || ':' || date '2026-12-12';
  if t is distinct from 'Te falta aprobar 4 cortes.' then raise exception '8. recordatorios_extra el sábado: %', t; end if;
  resumen := resumen || 'recordatorios_extra ok; ';

  -- 11: subido el domingo 13 a las 20:00 (después de las 12:00): ese domingo no cuenta; el lunes 14 cierran; el martes 15 sí.
  update public.cortes set estado = 'aprobado' where estado <> 'aprobado';
  insert into public.cortes (restaurant_id, day, cash, cash_tips, debit, credit, foto, subido_at)
  values (rid, '2025-01-09', 0, 0, 0, 0, 'prueba', (date '2026-12-13' + time '20:00') at time zone tz);
  n := private.recordatorios_cortes((date '2026-12-13' + time '23:00') at time zone tz);
  if n <> 0 then raise exception '11. avisó el mismo domingo del corte de la noche: %', n; end if;
  perform private.recordatorios_cortes((date '2026-12-15' + time '12:00') at time zone tz);
  select cuerpo into t from public.notificaciones where user_id = dueno and clave = 'cortes_por_aprobar:' || rid || ':' || date '2026-12-15';
  if t is distinct from 'Te falta aprobar el corte del ' || private.dia_texto(date '2025-01-09') || '.' then
    raise exception '11. martes 15: %', t;
  end if;
  resumen := resumen || 'subido de noche entra al día siguiente ok; ';

  -- 12: aprobar_hora bien escrita manda; mal escrita no truena y vale 12:00. Sigue pendiente el corte del caso 11 (subido el 13).
  update public.restaurants set settings = jsonb_set(settings, '{aprobar_hora}', '"15:00"') where id = rid;
  n := private.recordatorios_cortes((date '2026-12-16' + time '14:59') at time zone tz);
  if n <> 0 then raise exception '12. con 15:00 avisó a las 14:59: %', n; end if;
  perform private.recordatorios_cortes((date '2026-12-16' + time '15:00') at time zone tz);
  if not exists (select 1 from public.notificaciones where user_id = dueno and clave = 'cortes_por_aprobar:' || rid || ':' || date '2026-12-16') then
    raise exception '12. con 15:00 no avisó a las 15:00';
  end if;
  update public.restaurants set settings = jsonb_set(settings, '{aprobar_hora}', '"12h"') where id = rid;
  perform private.recordatorios_cortes((date '2026-12-17' + time '12:00') at time zone tz);
  if not exists (select 1 from public.notificaciones where user_id = dueno and clave = 'cortes_por_aprobar:' || rid || ':' || date '2026-12-17') then
    raise exception '12. con "12h" no avisó a las 12:00';
  end if;
  resumen := resumen || 'aprobar_hora ok; ';

  -- 9: ayer (día de caja); si ya tiene corte, quedó aprobado arriba: se deja rechazado para poder reenviarlo.
  dc := hoy - 1;
  update public.cortes set estado = 'rechazado' where restaurant_id = rid and day = dc;
  foto := rid || '/cortes/' || dc || '/' || gen_random_uuid() || '.jpg';
  insert into storage.objects (bucket_id, name, owner_id) values ('caja', foto, maria::text);
  perform set_config('request.jwt.claims', json_build_object('sub', maria, 'role', 'authenticated')::text, true);
  set local role authenticated;
  c := public.enviar_corte(rid, dc, 1000, 50, 2000, 3000, null, foto);
  -- tarjetas 2,000 + 3,000 = 5,000; la terminal trae 75.75 de más
  perform public.enviar_corte(rid, dc, 1000, 50, 2000, 3000, null, foto, null, 0, 0, 5075.75);
  reset role;
  t := 'Subieron el corte del ' || private.dia_texto(dc) || '. Está listo para que lo apruebes.';
  if not exists (select 1 from public.notificaciones where user_id = dueno and tipo = 'corte_listo' and titulo = 'Taru'
                 and clave like 'corte_listo:' || c || ':%' and cuerpo = t) then
    raise exception '9. falta el aviso de Taru: %', t;
  end if;
  if not exists (select 1 from public.notificaciones where user_id = dueno and tipo = 'corte_listo' and titulo = 'Taru'
                 and clave like 'corte_listo:' || c || ':%' and cuerpo = t || ' No cuadra con la terminal: trae $75.75 de más.') then
    raise exception '9. falta el aviso de Taru con la terminal de más';
  end if;
  resumen := resumen || 'corte_listo de Taru ok; ';

  -- 10
  if has_function_privilege('anon', 'private.recordatorios_cortes(timestamptz)', 'execute')
     or has_function_privilege('authenticated', 'private.recordatorios_cortes(timestamptz)', 'execute') then
    raise exception '10. anon o authenticated pueden ejecutar recordatorios_cortes';
  end if;
  resumen := resumen || 'permisos ok';

  raise exception 'OK: %', resumen;
end;
$$;
