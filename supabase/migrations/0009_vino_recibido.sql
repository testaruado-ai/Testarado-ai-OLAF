-- Pedido de vino: cada renglón se marca al llegar y sus botellas se suman a Vinos.
alter table public.wine_order_lines add column received_at timestamptz;

-- El pedido que ya existía llegó y los conteos actuales ya lo incluyen:
-- se marca recibido antes de crear el trigger para no sumar dos veces.
update public.wine_order_lines set received_at = created_at;

-- Solo la transición nulo <-> fecha mueve la existencia; marcar dos veces no suma dos veces.
-- Corre como quien edita (sin security definer), así que aplica la RLS de wines.
create function private.wine_line_stock() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.received_at is null and new.received_at is not null then
    update public.wines set stock = stock + new.qty where id = new.wine_id;
  elsif old.received_at is not null and new.received_at is null then
    update public.wines set stock = stock - old.qty where id = old.wine_id;
  end if;
  return new;
end $$;
revoke all on function private.wine_line_stock() from public, anon;

create trigger wine_line_stock
  before update of received_at on public.wine_order_lines
  for each row execute function private.wine_line_stock();
