-- 0060: la factura de vinos se guarda de una sola vez y avisa si ya se había subido.
-- 4 dic: el guardado iba vino por vino desde el celular. Se cortó a la mitad (seis vinos entraron y Violante no) y, al
-- subir la factura otra vez, las botellas se contaron dos veces. Ahora todo pasa en una operación: entra completa o no entra.

-- 1. Facturas ya guardadas. No guarda la factura: solo su huella (qué vinos y cuántas botellas) para reconocerla.
create table public.facturas_vino (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  huella text not null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index facturas_vino_huella on public.facturas_vino (restaurant_id, huella, created_at);
alter table public.facturas_vino enable row level security;
revoke all on public.facturas_vino from anon, authenticated;
grant select, insert on public.facturas_vino to authenticated;
create policy facturas_vino_select on public.facturas_vino for select to authenticated
  using (private.manda_en(restaurant_id, 'barra'));
create policy facturas_vino_insert on public.facturas_vino for insert to authenticated
  with check (private.manda_en(restaurant_id, 'barra') and created_by = (select auth.uid()));

-- 2. Guardar la factura. Corre con los permisos de quien la sube: las políticas de vinos y pedidos siguen mandando.
--    p_lineas: [{wine_id o null, nombre, bodega, tipo, uva, cantidad, costo}], un renglón por vino.
--    Si esa misma factura se guardó en los últimos 3 días y no viene p_forzar, no guarda nada y regresa
--    {repetida: cuándo}. Si guarda, regresa {nuevos, actualizados, recibidos}.
create function public.guardar_factura_vinos(p_restaurant uuid, p_proveedor uuid, p_lineas jsonb, p_forzar boolean default false)
returns jsonb
language plpgsql set search_path = '' as $$
declare
  l jsonb;
  i int;
  ol record;
  v_ids uuid[] := '{}';
  v_id uuid;
  v_cant int;
  v_costo numeric;
  v_resto numeric;
  v_nombre text;
  v_bodega text;
  v_uva text;
  v_huella text;
  v_antes timestamptz;
  n int := 0;
  m int := 0;
  r int := 0;
begin
  if not private.manda_en(p_restaurant, 'barra') then
    raise exception 'Solo el dueño o quien manda en barra sube facturas de vino' using errcode = '42501';
  end if;
  if jsonb_typeof(p_lineas) is distinct from 'array' or jsonb_array_length(p_lineas) not between 1 and 200 then
    raise exception 'La factura no trae renglones' using errcode = '22023';
  end if;
  -- Una factura a la vez por restaurante: dos toques seguidos esperan su turno y el segundo ya la ve guardada.
  perform pg_advisory_xact_lock(hashtextextended('factura_vinos:' || p_restaurant::text, 0));

  -- a) A qué vino va cada renglón: el que mandó la pantalla o, si viene como nuevo, uno con ese mismo nombre y bodega
  --    (pasa cuando el guardado anterior sí entró pero la respuesta no llegó al celular). Nada se escribe todavía.
  for i in 0 .. jsonb_array_length(p_lineas) - 1 loop
    l := p_lineas -> i;
    v_nombre := btrim(l ->> 'nombre');
    v_bodega := nullif(btrim(l ->> 'bodega'), '');
    v_uva := nullif(btrim(l ->> 'uva'), '');
    v_cant := (l ->> 'cantidad')::int;
    v_costo := (l ->> 'costo')::numeric;
    if coalesce(v_nombre, '') = '' or char_length(v_nombre) > 120 or char_length(v_bodega) > 120 or char_length(v_uva) > 120
       or v_cant is null or v_cant not between 1 and 9999
       or v_costo is null or v_costo = 'NaN' or v_costo not between 0 and 9999999
       or (l ->> 'tipo') not in ('tinto', 'blanco', 'rosado', 'naranja') then
      raise exception 'El renglón % de la factura no es válido', i + 1 using errcode = '22023';
    end if;
    if l ->> 'wine_id' is not null then
      select w.id into v_id from public.wines w where w.id = (l ->> 'wine_id')::uuid and w.restaurant_id = p_restaurant;
      if v_id is null then
        raise exception 'Un vino de la factura ya no está en el catálogo. Vuelve a subirla.';
      end if;
    else
      select w.id into v_id from public.wines w
      where w.restaurant_id = p_restaurant and lower(btrim(w.name)) = lower(v_nombre)
        and coalesce(lower(btrim(w.winery)), '') = coalesce(lower(v_bodega), '')
      order by w.created_at, w.id limit 1;
    end if;
    if v_id = any (v_ids) then
      raise exception 'La factura trae dos veces el mismo vino' using errcode = '22023';
    end if;
    v_ids := v_ids || v_id; -- null: es nuevo de verdad
  end loop;

  -- b) ¿Ya se guardó esta misma factura? Solo puede ser si todos sus vinos ya existen. La huella no lleva costo:
  --    la IA lo lee distinto de una vez a otra.
  if array_position(v_ids, null) is null then
    select md5(string_agg(s.p, ',' order by s.p)) into v_huella
    from (select v_ids[o]::text || '=' || ((p_lineas -> (o - 1)) ->> 'cantidad')::int as p from generate_subscripts(v_ids, 1) o) s;
    select max(f.created_at) into v_antes from public.facturas_vino f
    where f.restaurant_id = p_restaurant and f.huella = v_huella and f.created_at > now() - interval '3 days';
    if v_antes is not null and not coalesce(p_forzar, false) then
      return jsonb_build_object('repetida', v_antes);
    end if;
  end if;

  -- c) Guardar. Cualquier error deshace todo.
  for i in 0 .. jsonb_array_length(p_lineas) - 1 loop
    l := p_lineas -> i;
    v_bodega := nullif(btrim(l ->> 'bodega'), '');
    v_uva := nullif(btrim(l ->> 'uva'), '');
    v_cant := (l ->> 'cantidad')::int;
    v_costo := (l ->> 'costo')::numeric;
    v_id := v_ids[i + 1];
    if v_id is null then
      -- En $0 queda sin costo: con costo 0 la carta saldría en $0.
      insert into public.wines (restaurant_id, name, winery, color, grape, cost, supplier_id, stock, is_new, on_list)
      values (p_restaurant, btrim(l ->> 'nombre'), v_bodega, l ->> 'tipo', v_uva, nullif(v_costo, 0), p_proveedor, v_cant, true, true)
      returning id into v_id;
      v_ids[i + 1] := v_id;
      n := n + 1;
    else
      -- Los renglones del pedido en camino que la factura alcanza completos se dan por recibidos, del más viejo al más
      -- nuevo (su trigger suma esas botellas); lo que sobra se suma directo. Así no se cuenta dos veces la misma entrega.
      v_resto := v_cant;
      for ol in
        select wl.id, wl.qty from public.wine_order_lines wl join public.wine_orders o on o.id = wl.wine_order_id
        where wl.restaurant_id = p_restaurant and wl.wine_id = v_id and wl.received_at is null
        order by o.ordered_on, o.created_at, wl.created_at, wl.id
      loop
        if ol.qty <= v_resto then
          update public.wine_order_lines set received_at = now() where id = ol.id and received_at is null;
          if found then -- si alguien lo recibió en ese instante, sus botellas ya están sumadas: no cuenta aquí
            v_resto := v_resto - ol.qty;
            r := r + 1;
          end if;
        end if;
      end loop;
      -- Un renglón en $0 (bonificación) no borra el costo que ya tenía; bodega, tipo y uva solo se llenan si faltaban.
      update public.wines w
      set stock = w.stock + v_resto,
          cost = case when v_costo > 0 then v_costo else w.cost end,
          winery = coalesce(w.winery, v_bodega),
          color = coalesce(w.color, l ->> 'tipo'),
          grape = coalesce(w.grape, v_uva)
      where w.id = v_id;
      m := m + 1;
    end if;
  end loop;

  select md5(string_agg(s.p, ',' order by s.p)) into v_huella
  from (select v_ids[o]::text || '=' || ((p_lineas -> (o - 1)) ->> 'cantidad')::int as p from generate_subscripts(v_ids, 1) o) s;
  insert into public.facturas_vino (restaurant_id, huella) values (p_restaurant, v_huella);
  return jsonb_build_object('nuevos', n, 'actualizados', m, 'recibidos', r);
end;
$$;
revoke all on function public.guardar_factura_vinos(uuid, uuid, jsonb, boolean) from public, anon;
grant execute on function public.guardar_factura_vinos(uuid, uuid, jsonb, boolean) to authenticated;
