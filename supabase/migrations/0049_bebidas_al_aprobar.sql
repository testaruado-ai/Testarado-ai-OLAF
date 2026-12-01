-- 0049 aprobar_corte (1 dic, OK de Alex): un corte sin venta de bebidas ya no borra las que el dueño escribió
-- en Finanzas → Ventas (se quedan si siguen cabiendo en la venta del corte). Los turnos siguen en 8 y 4 h
-- hasta que Andrés diga qué pasa con quien sale unos minutos antes.

create or replace function public.aprobar_corte(p_corte uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.cortes;
  v_uid uuid := (select auth.uid());
  v_slug text;
begin
  select * into c from public.cortes where id = p_corte for update;
  if not found or v_uid is null or not private.has_role(c.restaurant_id, array['dueno']) then
    raise exception 'Solo el dueño aprueba cortes';
  end if;
  if c.estado = 'aprobado' then
    raise exception 'Ese corte ya fue aprobado';
  end if;

  insert into public.sales_days (restaurant_id, day, cash, cash_tips, debit, credit, bebidas)
  values (c.restaurant_id, c.day, c.cash, c.cash_tips, c.debit, c.credit, c.bebidas)
  on conflict (restaurant_id, day) do update
    set cash = excluded.cash, cash_tips = excluded.cash_tips, debit = excluded.debit, credit = excluded.credit,
        bebidas = case when excluded.bebidas is not null then excluded.bebidas
                       when public.sales_days.bebidas <= excluded.cash + excluded.debit + excluded.credit then public.sales_days.bebidas
                       end;

  update public.cortes set estado = 'aprobado', motivo = null, revisado_por = v_uid, revisado_at = now() where id = c.id;

  select r.slug into v_slug from public.restaurants r where r.id = c.restaurant_id;
  if c.subido_por is not null then
    perform private.avisar(c.restaurant_id, c.subido_por, 'corte_aprobado', 'Caja',
      'Tu corte del ' || private.dia_texto(c.day) || ' fue aprobado',
      '/' || v_slug || '/caja', 'corte_aprobado:' || c.id, true);
  end if;
end;
$$;
