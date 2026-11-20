-- Prueba de 0031 tareas: pasar una extra e historial. Todo corre en un do que termina en raise exception 'OK: ...': se deshace solo.
-- Correr con execute_sql en una sola llamada, despues de aplicar 0031. No sale nada por HTTP: el aviso con push encola la llamada
-- (0021), pero el raise final la deshace.
-- Usa de 'olaf' (memberships.username): andres (dueño) y, buscados en la base por staff.area, una cabeza (prefiere a paco),
-- dos cuentas de personal de su misma area (A y B, por username) y un jefe de otra area. Crea una persona sin cuenta
-- y le borra a B el turno de hoy (para que su extra pase al area).
-- Marcar solo se puede hoy (dia laboral). Si se corre a segundos de las 06:00 locales puede fallar: repetir.
-- Sin assert: "if (...) is not true" tambien falla con null.
do $$
declare
  rid uuid;
  tz text;
  hoy date;
  v_slug text;
  andres uuid;
  andres_nombre text;
  ar text;
  cab uuid;
  cab_staff uuid;
  cab_nombre text;
  otra uuid;
  otra_staff uuid;
  sin_cuenta uuid;
  ua uuid;
  sa uuid;
  na text;
  ub uuid;
  sb uuid;
  nb text;
  t_tpl uuid;
  t_txt text;
  e_id uuid;
  e_txt text := 'Prueba 0031 pasar';
  e_otra uuid;
  e_man uuid;
  e_man_txt text := 'Prueba 0031 mañana';
  j jsonb;
  o jsonb;
  rec record;
  n int;
  n2 int;
  acciones text[];
  resumen text := '';
begin
  select x.id, x.slug, coalesce(x.settings->>'timezone', 'America/Mexico_City') into rid, v_slug, tz
  from public.restaurants x where x.slug = 'olaf';
  select m.user_id, m.display_name into andres, andres_nombre
  from public.memberships m where m.restaurant_id = rid and m.username = 'andres' and m.role = 'dueno';
  -- Cabeza = jefe cuya persona (staff.area) es del area, con al menos dos cuentas de personal en esa area.
  select m.user_id, s.id, s.name, s.area into cab, cab_staff, cab_nombre, ar
  from public.memberships m join public.staff s on s.user_id = m.user_id and s.restaurant_id = m.restaurant_id
  where m.restaurant_id = rid and m.role = 'jefe' and s.active and s.area in ('sala', 'cocina', 'barra', 'loza')
    and (select count(*) from public.staff p join public.memberships pm on pm.user_id = p.user_id and pm.restaurant_id = p.restaurant_id
         where p.restaurant_id = rid and p.active and p.area = s.area and pm.role = 'personal') >= 2
  order by m.username is distinct from 'paco', m.username
  limit 1;
  select m.user_id, s.id, s.name into ua, sa, na
  from public.memberships m join public.staff s on s.user_id = m.user_id and s.restaurant_id = m.restaurant_id
  where m.restaurant_id = rid and m.role = 'personal' and s.active and s.area = ar order by m.username limit 1;
  select m.user_id, s.id, s.name into ub, sb, nb
  from public.memberships m join public.staff s on s.user_id = m.user_id and s.restaurant_id = m.restaurant_id
  where m.restaurant_id = rid and m.role = 'personal' and s.active and s.area = ar order by m.username limit 1 offset 1;
  select m.user_id, s.id into otra, otra_staff
  from public.memberships m join public.staff s on s.user_id = m.user_id and s.restaurant_id = m.restaurant_id
  where m.restaurant_id = rid and m.role = 'jefe' and s.active and s.area in ('sala', 'cocina', 'barra', 'loza') and s.area <> ar
  order by m.username limit 1;
  if (rid is not null and andres is not null and andres_nombre is not null and cab is not null and ua is not null and ub is not null
      and otra is not null and exists (select 1 from public.restaurants x where x.id = rid and 'tareas' = any(x.modules))) is not true then
    raise exception 'faltan datos demo: dueño andres, una cabeza con dos cuentas de personal de su area y un jefe de otra area';
  end if;
  hoy := private.dia_laboral(now(), tz);

  -- Arranque limpio del historial; B sin turno hoy; una persona sin cuenta en el area.
  -- Machote: una tarea activa sin foto y sin marca hoy; si no hay, una de prueba.
  delete from public.task_log where restaurant_id = rid;
  delete from public.shifts where restaurant_id = rid and staff_id = sb and day = hoy;
  insert into public.staff (restaurant_id, name, area) values (rid, 'Prueba 0031 sin cuenta', ar) returning id into sin_cuenta;
  select t.id, t.texto into t_tpl, t_txt
  from public.task_templates t
  where t.restaurant_id = rid and t.area = ar and t.activa and not t.pide_foto
    and not exists (select 1 from public.task_checks c where c.template_id = t.id and c.day = hoy)
  order by t.orden, t.created_at limit 1;
  if t_tpl is null then
    insert into public.task_templates (restaurant_id, area, momento, texto, orden)
    values (rid, ar, 'limpieza', 'Prueba 0031', 99) returning id, texto into t_tpl, t_txt;
  end if;

  -- 1. task_log no se lee directo.
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform 1 from public.task_log;
    raise exception 'el personal leyo task_log directo';
  exception when insufficient_privilege then null;
  end;

  -- 2. Machote: A marca (1 marco), marcar otra vez no agrega; B desmarca (1 desmarco), otra vez no agrega.
  perform public.marcar_tarea(t_tpl, hoy, true);
  perform public.marcar_tarea(t_tpl, hoy, true);
  reset role;
  select count(*) into n from public.task_log l
  where l.template_id = t_tpl and l.day = hoy and l.accion = 'marco' and l.by_user = ua and l.by_staff = sa
    and l.area = ar and l.texto = t_txt and not l.con_foto and l.extra_id is null;
  if n <> 1 then raise exception 'marco del machote: % renglones', n; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.marcar_tarea(t_tpl, hoy, false);
  perform public.marcar_tarea(t_tpl, hoy, false);
  reset role;
  select count(*) into n from public.task_log l
  where l.template_id = t_tpl and l.day = hoy and l.accion = 'desmarco' and l.by_user = ub and not l.con_foto;
  if n <> 1 then raise exception 'desmarco del machote: % renglones', n; end if;
  resumen := resumen || 'machote; ';

  -- 3. El dueño asigna una extra a A (y otra a alguien de otra area); la cabeza le pasa la de A a B.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  e_id := public.asignar_extra(rid, sa, hoy, e_txt);
  e_otra := public.asignar_extra(rid, otra_staff, hoy, 'Prueba 0031 otra area');
  reset role;
  update public.task_extras set aviso_area_at = now() where id = e_id;  -- como si ya hubiera pasado al area
  perform set_config('request.jwt.claims', json_build_object('sub', cab, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.reasignar_extra(e_id, sb);
  reset role;
  if (select x.staff_id = sb and x.area = ar and x.aviso_area_at is null from public.task_extras x where x.id = e_id) is not true then
    raise exception 'extra pasada: %', (select row_to_json(x) from public.task_extras x where x.id = e_id);
  end if;
  select * into rec from public.notificaciones nt where nt.user_id = ub and nt.clave = 'paso:' || e_id || ':' || sb;
  if (rec.tipo = 'tarea' and rec.titulo = 'Tarea nueva' and rec.push and rec.url = '/' || v_slug || '/tareas'
      and rec.cuerpo = cab_nombre || ' te pasó una tarea: ' || e_txt) is not true then
    raise exception 'aviso del paso: %', row_to_json(rec);
  end if;
  select count(*) into n from public.task_log l
  where l.extra_id = e_id and l.accion = 'paso' and l.de_staff = sa and l.a_staff = sb and l.by_user = cab and l.by_staff = cab_staff
    and l.area = ar and l.day = hoy and l.texto = e_txt and l.template_id is null;
  if n <> 1 then raise exception 'paso en el historial: % renglones', n; end if;

  -- B tampoco tiene turno hoy: la vuelta de avisos le avisa otra vez a la cabeza, con la clave de B.
  -- Ya avisada (aviso_area_at lleno), otra vuelta un minuto despues no la vuelve a tomar.
  perform private.recordatorios_tareas(now());
  if not exists (select 1 from public.notificaciones nt
                 where nt.user_id = cab and nt.tipo = 'tarea_al_area' and nt.clave = 'tarea_al_area:' || e_id || ':' || sb) then
    raise exception 'la cabeza no recibio el aviso al area de la persona nueva';
  end if;
  perform private.recordatorios_tareas(now() + interval '1 minute');
  if (select x.aviso_area_at = now() from public.task_extras x where x.id = e_id) is not true then
    raise exception 'una extra ya avisada se proceso otra vez';
  end if;
  resumen := resumen || 'aviso al area; ';

  -- Pasarla otra vez a B no; a alguien de otra area no; a alguien sin cuenta no; una extra de otra area no.
  -- Una cabeza de otra area no; el personal no.
  perform set_config('request.jwt.claims', json_build_object('sub', cab, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.reasignar_extra(e_id, sb);
    raise exception 'se paso a quien ya la tenia';
  exception when others then
    if sqlerrm <> 'Ya es de esa persona.' then raise exception 'misma persona: %', sqlerrm; end if;
  end;
  begin
    perform public.reasignar_extra(e_id, otra_staff);
    raise exception 'la cabeza paso la extra a otra area';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'a otra area: %', sqlerrm; end if;
  end;
  begin
    perform public.reasignar_extra(e_id, sin_cuenta);
    raise exception 'se paso a alguien sin cuenta';
  exception when others then
    if sqlerrm <> 'Esa persona no tiene cuenta.' then raise exception 'sin cuenta: %', sqlerrm; end if;
  end;
  begin
    perform public.reasignar_extra(e_otra, sa);
    raise exception 'la cabeza paso una extra de otra area';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'extra de otra area: %', sqlerrm; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', otra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.reasignar_extra(e_id, sa);
    raise exception 'una cabeza de otra area paso la extra';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'cabeza de otra area: %', sqlerrm; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.reasignar_extra(e_id, sa);
    raise exception 'el personal paso la extra';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'personal pasa: %', sqlerrm; end if;
  end;
  reset role;
  resumen := resumen || 'pasar; ';

  -- 4. B desmarca su extra sin hacer (no queda nada), la marca dos veces (un solo marco); ya hecha no se pasa.
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.marcar_extra(e_id, hoy, false);
  perform public.marcar_extra(e_id, hoy, true);
  perform public.marcar_extra(e_id, hoy, true);
  reset role;
  select count(*) filter (where l.accion = 'marco' and l.by_user = ub and l.by_staff = sb), count(*) filter (where l.accion = 'desmarco')
  into n, n2 from public.task_log l where l.extra_id = e_id;
  if (n = 1 and n2 = 0) is not true then raise exception 'marcar extra: % marco, % desmarco', n, n2; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', cab, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.reasignar_extra(e_id, sa);
    raise exception 'se paso una extra hecha';
  exception when others then
    if sqlerrm <> 'Esa tarea ya no se puede pasar.' then raise exception 'extra hecha: %', sqlerrm; end if;
  end;
  resumen := resumen || 'marcar extra; ';

  -- 5. Historial: la cabeza lo ve; el dueño ve 3 o mas, del mas nuevo al mas viejo, con quien; otra area y el personal no.
  j := public.historial_tareas(rid, ar, hoy);
  if jsonb_typeof(j) <> 'array' then raise exception 'historial de la cabeza: %', j; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.historial_tareas(rid, ar, hoy);
  if jsonb_array_length(j) < 3 then raise exception 'historial corto: %', j; end if;
  select count(*) into n
  from jsonb_array_elements(j) with ordinality a(x, i)
  join jsonb_array_elements(j) with ordinality b(y, k) on k = i + 1
  where (x->>'at')::timestamptz < (y->>'at')::timestamptz;
  if n <> 0 then raise exception 'historial fuera de orden: %', j; end if;
  if exists (select 1 from jsonb_array_elements(j) x where x->>'quien' is null) then raise exception 'quien nulo: %', j; end if;
  -- Lo de esta prueba, en orden: marco de la extra, paso, desmarco y marco del machote.
  select array_agg(x->>'accion' order by i) into acciones
  from jsonb_array_elements(j) with ordinality a(x, i) where x->>'texto' in (t_txt, e_txt);
  if acciones is distinct from array['marco', 'paso', 'desmarco', 'marco'] then raise exception 'acciones: %', acciones; end if;
  o := (select x from jsonb_array_elements(j) x where x->>'accion' = 'paso' and x->>'texto' = e_txt);
  if (o->>'quien' = cab_nombre and o->>'de' = na and o->>'a' = nb and (o->>'con_foto')::boolean = false) is not true then
    raise exception 'renglon paso: %', o;
  end if;
  o := (select x from jsonb_array_elements(j) x where x->>'accion' = 'desmarco' and x->>'texto' = t_txt);
  if (o->>'quien' = nb and o->'de' = 'null'::jsonb and o->'a' = 'null'::jsonb) is not true then
    raise exception 'renglon desmarco: %', o;
  end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', otra, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.historial_tareas(rid, ar, hoy);
    raise exception 'una cabeza de otra area vio el historial';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'historial otra area: %', sqlerrm; end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.historial_tareas(rid, ar, hoy);
    raise exception 'el personal vio el historial';
  exception when others then
    if sqlerrm <> 'sin permiso' then raise exception 'historial personal: %', sqlerrm; end if;
  end;
  reset role;
  resumen := resumen || 'historial; ';

  -- 6. El dueño pasa una extra de mañana de A a B: el aviso termina en (mañana); en el historial de mañana sale con su
  -- nombre de cuenta y sin persona.
  perform set_config('request.jwt.claims', json_build_object('sub', andres, 'role', 'authenticated')::text, true);
  set local role authenticated;
  e_man := public.asignar_extra(rid, sa, hoy + 1, e_man_txt);
  perform public.reasignar_extra(e_man, sb);
  j := public.historial_tareas(rid, ar, hoy + 1);
  reset role;
  if not exists (select 1 from public.notificaciones nt
                 where nt.user_id = ub and nt.clave = 'paso:' || e_man || ':' || sb
                   and nt.cuerpo = andres_nombre || ' te pasó una tarea: ' || e_man_txt || ' (mañana)') then
    raise exception 'aviso del paso de mañana: %',
      (select row_to_json(nt) from public.notificaciones nt where nt.user_id = ub and nt.clave = 'paso:' || e_man || ':' || sb);
  end if;
  select count(*) into n from public.task_log l
  where l.extra_id = e_man and l.accion = 'paso' and l.by_user = andres and l.by_staff is null and l.day = hoy + 1;
  if n <> 1 then raise exception 'paso del dueño: % renglones', n; end if;
  o := (select x from jsonb_array_elements(j) x where x->>'accion' = 'paso' and x->>'texto' = e_man_txt);
  if (o->>'quien' = andres_nombre and o->>'de' = na and o->>'a' = nb) is not true then
    raise exception 'renglon paso del dueño: %', o;
  end if;
  resumen := resumen || 'paso del dueño';

  raise exception 'OK: 0031 (%)', resumen;
end $$;
