-- 0021 avisos al instante (aprobada por Alex el 2026-11-16).
-- Cada aviso con push se manda en cuanto se crea, sin esperar el cron de 5 min. pg_net lo envia despues del commit: no frena a quien paga o marca.
-- El cron de 0017 sigue: recordatorios de entrada/salida y reintento de los que fallen. La funcion avisos aparta cada aviso una sola vez: no llega doble.
create function private.aviso_al_instante() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.enviar_avisos();
  return null;
end;
$$;
revoke all on function private.aviso_al_instante() from public, anon, authenticated;

create trigger notificaciones_al_instante after insert on public.notificaciones
  for each row when (new.push) execute function private.aviso_al_instante();
