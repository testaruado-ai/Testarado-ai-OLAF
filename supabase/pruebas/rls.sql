-- Prueba de RLS (Tarea 3). Corre todo en una transacción que termina en rollback: no deja datos.
-- Correr con execute_sql en una sola llamada. La salida es la última SELECT: una fila por prueba, ok = true.
begin;

create temp table t3 (n int, prueba text, esperado text, real text) on commit drop;
grant all on t3 to authenticated, anon;

-- Datos: restaurantes A y B, dueño y personal de A, una venta en cada restaurante.
insert into auth.users (id, email, aud, role) values
  ('11111111-1111-4111-8111-111111111111', 'dueno-a@prueba.test', 'authenticated', 'authenticated'),
  ('22222222-2222-4222-8222-222222222222', 'personal-a@prueba.test', 'authenticated', 'authenticated');
insert into public.restaurants (id, slug, name) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'prueba-a', 'Restaurante A'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'prueba-b', 'Restaurante B');
insert into public.memberships (user_id, restaurant_id, role) values
  ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'dueno'),
  ('22222222-2222-4222-8222-222222222222', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'personal');
insert into public.sales_days (restaurant_id, day, cash) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-11-10', 1000),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2026-11-10', 2000);

-- Dueño de A.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '11111111-1111-4111-8111-111111111111', 'role', 'authenticated')::text, true);
insert into t3 select 1, 'dueno A: filas de sales_days', '1', count(*)::text from public.sales_days;
insert into t3 select 2, 'dueno A: filas de sales_days de B', '0', count(*)::text from public.sales_days where restaurant_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
insert into t3 select 3, 'dueno A: filas de restaurants', '1', count(*)::text from public.restaurants;
insert into t3 select 4, 'dueno A: filas de memberships', '2', count(*)::text from public.memberships;
with u as (update public.restaurants set name = 'hackeado' where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' returning 1)
insert into t3 select 5, 'dueno A: update de restaurants B', '0', count(*)::text from u;
do $$ begin
  insert into public.sales_days (restaurant_id, day) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2026-11-11');
  insert into t3 values (6, 'dueno A: insert en sales_days de B', 'bloqueado', 'permitido');
exception when insufficient_privilege then
  insert into t3 values (6, 'dueno A: insert en sales_days de B', 'bloqueado', 'bloqueado');
end $$;

-- Personal de A.
select set_config('request.jwt.claims', json_build_object('sub', '22222222-2222-4222-8222-222222222222', 'role', 'authenticated')::text, true);
insert into t3 select 7, 'personal A: filas de sales_days', '0', count(*)::text from public.sales_days;
insert into t3 select 8, 'personal A: filas de restaurants', '1', count(*)::text from public.restaurants;
insert into t3 select 9, 'personal A: filas de memberships (solo la suya)', '1', count(*)::text from public.memberships;
do $$ begin
  insert into public.sales_days (restaurant_id, day) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '2026-11-11');
  insert into t3 values (10, 'personal A: insert en sales_days', 'bloqueado', 'permitido');
exception when insufficient_privilege then
  insert into t3 values (10, 'personal A: insert en sales_days', 'bloqueado', 'bloqueado');
end $$;
do $$ begin
  insert into public.shortages (restaurant_id, area, description) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'cocina', 'prueba');
  insert into t3 values (11, 'personal A: captura faltante', 'permitido', 'permitido');
exception when insufficient_privilege then
  insert into t3 values (11, 'personal A: captura faltante', 'permitido', 'bloqueado');
end $$;
do $$ begin
  insert into public.shortages (restaurant_id, area, description, status) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'cocina', 'prueba', 'aprobado');
  insert into t3 values (12, 'personal A: faltante ya aprobado', 'bloqueado', 'permitido');
exception when insufficient_privilege then
  insert into t3 values (12, 'personal A: faltante ya aprobado', 'bloqueado', 'bloqueado');
end $$;
with u as (update public.shortages set status = 'aprobado' returning 1)
insert into t3 select 13, 'personal A: aprobar faltante', '0', count(*)::text from u;

-- anon no tiene grants.
set local role anon;
do $$ begin
  perform count(*) from public.sales_days;
  insert into t3 values (14, 'anon: select en sales_days', 'bloqueado', 'permitido');
exception when insufficient_privilege then
  insert into t3 values (14, 'anon: select en sales_days', 'bloqueado', 'bloqueado');
end $$;

reset role;
select n, prueba, esperado, real, esperado = real as ok from t3 order by n;
rollback;
