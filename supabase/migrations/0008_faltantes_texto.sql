-- La cantidad de un faltante se guarda tal como se escribe ("2 kg", "1/2 kg").
alter table public.shortages alter column qty type text using qty::text;

-- Quien aprueba y cuando lo pone la base, no el reloj del cliente.
create function private.shortage_approval() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.status = 'aprobado' and old.status is distinct from 'aprobado' then
    new.approved_by := auth.uid();
    new.approved_at := now();
  end if;
  return new;
end $$;
revoke all on function private.shortage_approval() from public, anon;

create trigger shortage_approval before update on public.shortages
  for each row execute function private.shortage_approval();
