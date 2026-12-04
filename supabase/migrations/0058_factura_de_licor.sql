-- 0058: factura de licor. Andrés (4 dic): "que se suba la factura y que manualmente Cris agregue los licores".
-- Quien manda en barra sube desde Barra la foto de la factura con su proveedor y su monto. Queda como gasto en la
-- categoría "Proveedores de barra" y el dueño la ve en Caja › Gastos. No mueve el inventario.

-- 1. Un origen más: 'factura'. Siempre con foto y en "Proveedores de barra" (es la que cuenta para el costo de bebidas).
alter table public.gastos drop constraint gastos_origen_check;
alter table public.gastos add constraint gastos_origen_check check (origen in ('dueno', 'tarjeta', 'factura'));
alter table public.gastos add constraint gastos_factura_check check (origen <> 'factura' or (foto is not null and categoria is not null and categoria = 'Proveedores de barra'));

-- 2. Mismas reglas que el vale del jefe de sala, para quien manda en barra: ve las facturas, sube las suyas
--    (hoy o 7 días antes) y borra la suya el mismo día.
drop policy gastos_select on public.gastos;
create policy gastos_select on public.gastos for select to authenticated
  using (private.has_role(restaurant_id, array['dueno'])
         or (origen = 'tarjeta' and private.jefe_de_sala(restaurant_id))
         or (origen = 'factura' and private.manda_en(restaurant_id, 'barra')));
drop policy gastos_insert on public.gastos;
create policy gastos_insert on public.gastos for insert to authenticated
  with check (private.has_role(restaurant_id, array['dueno'])
              or (((origen = 'tarjeta' and private.jefe_de_sala(restaurant_id))
                   or (origen = 'factura' and private.manda_en(restaurant_id, 'barra')))
                  and creado_por = (select auth.uid())
                  and day between private.dia_caja(restaurant_id, now()) - 7 and private.dia_caja(restaurant_id, now())));
drop policy gastos_delete on public.gastos;
create policy gastos_delete on public.gastos for delete to authenticated
  using (private.has_role(restaurant_id, array['dueno'])
         or (((origen = 'tarjeta' and private.jefe_de_sala(restaurant_id))
              or (origen = 'factura' and private.manda_en(restaurant_id, 'barra')))
             and creado_por = (select auth.uid())
             and private.dia_caja(restaurant_id, created_at) = private.dia_caja(restaurant_id, now())));

-- 3. Fotos del bucket 'caja': también sube quien manda en barra (la factura va en la carpeta de gastos).
create or replace function private.foto_caja(p_rid text, p_solo_dueno boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_rid ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then case when p_solo_dueno then private.has_role(p_rid::uuid, array['dueno'])
                        else private.jefe_de_sala(p_rid::uuid) or private.manda_en(p_rid::uuid, 'barra') end
              else false end;
$$;

-- 4. La actividad de una factura es de barra (la del vale ya era de sala): quien manda en barra la recibe en vivo y
--    su lista de facturas se entera si el dueño quita una. Solo cambian esos dos renglones de
--    private.actividad_registrar; el resto de la función se queda tal cual (por eso no se copia entera aquí).
do $$
declare
  def text := pg_get_functiondef('private.actividad_registrar()'::regprocedure);
  viejo text;
  v text;
begin
  foreach v in array array['old', 'new'] loop
    viejo := format($a$case when %s.origen = 'tarjeta' then 'sala' end$a$, v);
    if (length(def) - length(replace(def, viejo, ''))) / length(viejo) <> 1 then
      raise exception 'private.actividad_registrar ya no es la versión esperada: revisa el paso 4 de 0058';
    end if;
    def := replace(def, viejo, format($a$case %s.origen when 'tarjeta' then 'sala' when 'factura' then 'barra' end$a$, v));
  end loop;
  execute def;
end;
$$;
