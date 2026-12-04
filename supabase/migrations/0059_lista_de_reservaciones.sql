-- 0059: lista de reservaciones del día. Lu (jefa de sala, 4 dic): al guardar la captura solo quedaban las personas por
-- turno y necesitan ver las horas. La captura ya trae cada reservación; ahora se guarda con el pack de su servicio.

-- 1. La lista: arreglo de {hora "HH:MM", nombre, personas}. Opcional (los packs puestos a mano no la traen) y con tope.
alter table public.packs add column lista jsonb
  constraint packs_lista_check check (lista is null or case when jsonb_typeof(lista) = 'array'
    then jsonb_array_length(lista) <= 300 and octet_length(lista::text) <= 40000 else false end);

-- 2. Los nombres de los clientes no se guardan para siempre: al guardar una lista se borran las de ese restaurante
--    de más de 7 días. Los totales se quedan. Corre con los permisos de quien guarda (dueño o jefe, que ya editan packs).
create function private.packs_lista_vieja() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.packs set lista = null where restaurant_id = new.restaurant_id and day < new.day - 7 and lista is not null;
  return null;
end;
$$;
revoke all on function private.packs_lista_vieja() from public, anon, authenticated;
create trigger packs_lista_vieja after insert or update of lista on public.packs
  for each row when (new.lista is not null) execute function private.packs_lista_vieja();
