-- 0005 endurecer: autoría automática, área válida en faltantes y captura de personal sin aprobar.

-- (a) Las columnas *_by toman el usuario de la sesión: el default la llena cuando el cliente la omite.
alter table public.orders alter column created_by set default auth.uid();
alter table public.order_items alter column updated_by set default auth.uid();
alter table public.shortages alter column created_by set default auth.uid();
alter table public.inventory_counts alter column counted_by set default auth.uid();
alter table public.packs alter column updated_by set default auth.uid();

-- (b) Áreas válidas en faltantes.
alter table public.shortages add constraint shortages_area_check check (area in ('cocina', 'limpieza', 'barra'));

-- (c) El personal solo captura: no puede traer aprobación ya puesta.
drop policy shortages_insert on public.shortages;
create policy shortages_insert on public.shortages for insert to authenticated
  with check (
    private.is_member(restaurant_id)
    and (
      (status = 'capturado' and approved_by is null and approved_at is null)
      or private.has_role(restaurant_id, array['dueno', 'jefe'])
    )
  );
