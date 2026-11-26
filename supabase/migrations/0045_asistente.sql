-- 0045: historial y notas del asistente con chat libre (spec 2026-11-26-asistente-chat-libre-design).
-- Solo el dueño, y cada quien sus filas. El estado de una propuesta lo cambia la ruta con la sesión del dueño:
-- una fila fabricada desde el navegador solo puede pedir lo que el dueño ya puede hacer en las pantallas.

create table public.asistente_mensajes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  at timestamptz not null default now(),
  de text not null check (de in ('andres', 'asistente', 'accion')),
  texto text not null,
  accion jsonb,          -- la propuesta (tipo, texto, datos, detalle)
  estado text check (estado in ('pendiente', 'hecha', 'fallo', 'rechazada')),
  tokens_in int,         -- null = no hubo llamada al modelo (preguntas rápidas, acciones)
  tokens_out int,
  tokens_cache int
);
create index asistente_mensajes_restaurant_at on public.asistente_mensajes (restaurant_id, at desc);

create table public.asistente_notas (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  texto text not null check (char_length(texto) between 1 and 200)
);
create index asistente_notas_restaurant on public.asistente_notas (restaurant_id);

revoke all on public.asistente_mensajes, public.asistente_notas from anon, authenticated;
grant select, insert, update on public.asistente_mensajes to authenticated;
grant select, insert, delete on public.asistente_notas to authenticated;
alter table public.asistente_mensajes enable row level security;
alter table public.asistente_notas enable row level security;

create policy asistente_mensajes_select on public.asistente_mensajes for select to authenticated
  using (user_id = (select auth.uid()) and private.has_role(restaurant_id, array['dueno']));
create policy asistente_mensajes_insert on public.asistente_mensajes for insert to authenticated
  with check (user_id = (select auth.uid()) and private.has_role(restaurant_id, array['dueno']));
create policy asistente_mensajes_update on public.asistente_mensajes for update to authenticated
  using (user_id = (select auth.uid()) and private.has_role(restaurant_id, array['dueno']))
  with check (user_id = (select auth.uid()) and private.has_role(restaurant_id, array['dueno']));

create policy asistente_notas_select on public.asistente_notas for select to authenticated
  using (user_id = (select auth.uid()) and private.has_role(restaurant_id, array['dueno']));
create policy asistente_notas_insert on public.asistente_notas for insert to authenticated
  with check (user_id = (select auth.uid()) and private.has_role(restaurant_id, array['dueno']));
create policy asistente_notas_delete on public.asistente_notas for delete to authenticated
  using (user_id = (select auth.uid()) and private.has_role(restaurant_id, array['dueno']));

-- Tope de 40 notas por restaurante. security definer: cuenta todas, no solo las que deja ver RLS.
create function private.asistente_notas_tope() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.asistente_notas n where n.restaurant_id = new.restaurant_id) >= 40 then
    raise exception 'tope de notas';
  end if;
  return new;
end;
$$;
revoke all on function private.asistente_notas_tope() from public, anon, authenticated;

create trigger asistente_notas_tope before insert on public.asistente_notas
  for each row execute function private.asistente_notas_tope();
