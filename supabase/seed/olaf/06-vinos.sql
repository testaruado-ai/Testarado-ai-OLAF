-- 06 vinos: costos reales de Terra & Mondo (A21 y sección 5.3) con precio de carta de la sección 5.2.
-- bottle_price_override solo cuando el precio de carta difiere de la fórmula (costo < 800: x3 x1.16; si no x2.5 x1.16; redondeo hacia arriba a múltiplo de 5).
-- Los vinos de la carta sin costo conocido entran con cost null (migración 0007) y bottle_price_override = precio de carta.
insert into public.wines (restaurant_id, name, denomination, abv, vintage, winery, color, supplier_id, cost, bottle_price_override, glass_price, on_list, is_new, stock)
select r.id, v.name, v.denomination, v.abv, v.vintage, v.winery, v.color, case when v.cost is null then null else s.id end, v.cost, v.override, v.glass, v.on_list, v.is_new, v.stock
from (select id from public.restaurants where slug = 'olaf') r
left join public.suppliers s on s.restaurant_id = r.id and s.name = 'Terra & Mondo'
cross join (values
  ('Pinot Grigio', 'Veneto DOC', 12.5::numeric, 2025::integer, 'Castello di Roncade', 'blanco', 250::numeric, null::numeric, 240::numeric, true, false, 3),
  ('Trebbiano d''Abruzzo', 'DOC', 12::numeric, 2023::integer, 'Fattoria La Valentina', 'blanco', 350::numeric, 1200::numeric, null::numeric, true, false, 5.6),
  ('Pungirosa', 'DOCG', 12::numeric, 2025::integer, 'Cantine Rivera', 'rosado', 340::numeric, null::numeric, null::numeric, true, true, 2),
  ('Montepulciano d''Abruzzo', 'DOC', 12::numeric, 2023::integer, 'Fattoria La Valentina', 'tinto', 360::numeric, 1200::numeric, 240::numeric, true, false, 0),
  ('Negroamaro', 'IGT', 13.5::numeric, 2022::integer, 'Cantine Rivera', 'tinto', 330::numeric, null::numeric, 275::numeric, true, true, 0.6),
  ('Haurio Chianti', 'DOCG', 13.5::numeric, 2022::integer, 'Mormoraia', 'tinto', 475::numeric, 1650::numeric, null::numeric, true, true, 3),
  ('Rosso di Montalcino', 'DOC', 14.5::numeric, 2021::integer, 'Cantina La Serena', 'tinto', 625::numeric, null::numeric, null::numeric, true, true, 2),
  ('Violante', 'Puglia DOC', 13::numeric, 2022::integer, 'Cantine Rivera', 'tinto', 330::numeric, null::numeric, 245::numeric, true, false, 1.4),
  ('Corte di Giso Rosso', null, null::numeric, null::integer, 'Terredora', 'tinto', 530::numeric, null::numeric, null::numeric, true, true, 0),
  ('Rame', null, null::numeric, null::integer, 'Cordero San Giorgio', 'naranja', 570::numeric, null::numeric, null::numeric, true, true, 2),
  ('Carmere Piu', null, null::numeric, null::integer, 'Inama', 'tinto', 670::numeric, 2330::numeric, null::numeric, true, true, 0),
  ('Tiamat', null, null::numeric, null::integer, 'Cordero San Giorgio', 'tinto', 690::numeric, 2400::numeric, null::numeric, true, true, 0),
  ('Exergia', null, null::numeric, null::integer, 'Cordero San Giorgio', 'blanco', 690::numeric, 2400::numeric, null::numeric, true, true, 2),
  ('Solito', null, null::numeric, null::integer, 'Cordero Mario', 'tinto', 725::numeric, null::numeric, null::numeric, true, true, 2),
  ('Roero Arneis', null, null::numeric, null::integer, 'Vietti', 'blanco', 890::numeric, 2580::numeric, null::numeric, true, true, 1),
  ('Ripassa', null, null::numeric, null::integer, 'Zenato', 'tinto', 910::numeric, 2450::numeric, null::numeric, true, false, 2),
  ('Casina Luisini Langhe', null, null::numeric, null::integer, 'Casina Luisini', 'blanco', null::numeric, 2250::numeric, null::numeric, true, false, 0),
  ('Pinot Grigio Cordero', null, null::numeric, null::integer, 'Cordero San Giorgio', 'blanco', null::numeric, 1420::numeric, null::numeric, true, false, 0),
  ('Ostrea Mormoralla', null, null::numeric, null::integer, 'Mormoraia', 'blanco', null::numeric, 2250::numeric, null::numeric, true, false, 0),
  ('Tareni Grillo', null, null::numeric, null::integer, 'Tareni', 'blanco', null::numeric, 1100::numeric, 220::numeric, true, false, 0),
  ('Terenzuola Vermentino', null, null::numeric, null::integer, 'Terenzuola', 'blanco', null::numeric, 1800::numeric, null::numeric, true, false, 0),
  ('Vin Soave', null, null::numeric, null::integer, 'Inama', 'blanco', null::numeric, 1875::numeric, null::numeric, true, false, 0),
  ('La Merla', null, null::numeric, null::integer, 'Terenzuola', 'blanco', null::numeric, 2275::numeric, null::numeric, true, false, 0),
  ('Rose di Nerè', null, null::numeric, null::integer, 'Feudo Maccari', 'rosado', null::numeric, 1200::numeric, null::numeric, true, false, 0),
  ('Amarone', null, null::numeric, null::integer, 'Zenato', 'tinto', null::numeric, 4850::numeric, null::numeric, true, false, 0),
  ('Barbera d''Alba', null, null::numeric, null::integer, 'Elio Altare', 'tinto', null::numeric, 2175::numeric, null::numeric, true, false, 0),
  ('Brunello di Montalcino', null, null::numeric, null::integer, 'Casanova di Neri', 'tinto', null::numeric, 4950::numeric, null::numeric, true, false, 0),
  ('San Giorgio', null, null::numeric, null::integer, 'Cordero San Giorgio', 'tinto', null::numeric, 1850::numeric, null::numeric, true, false, 0),
  ('Langhe', null, null::numeric, null::integer, 'Elio Altare', 'tinto', null::numeric, 2150::numeric, null::numeric, true, false, 0),
  ('Langhe Nebbiolo', null, null::numeric, null::integer, 'Oddero', 'tinto', null::numeric, 2350::numeric, null::numeric, true, false, 0),
  ('Olli', null, null::numeric, null::integer, 'Feudo Maccari', 'tinto', null::numeric, 1200::numeric, 240::numeric, true, false, 0),
  ('Podere Montepucciano', null, null::numeric, null::integer, 'Podere Montepucciano', 'tinto', null::numeric, 1000::numeric, null::numeric, true, false, 0),
  ('Ripasso', null, null::numeric, null::integer, 'Tommasi', 'tinto', null::numeric, 2150::numeric, null::numeric, true, false, 0),
  ('Valpolicella', null, null::numeric, null::integer, 'Tommasi', 'tinto', null::numeric, 1650::numeric, 295::numeric, true, false, 0)
) as v(name, denomination, abv, vintage, winery, color, cost, override, glass, on_list, is_new, stock)
where not exists (select 1 from public.wines x where x.restaurant_id = r.id and x.name = v.name and x.winery = v.winery);

-- Pedido de vinos de noviembre a Terra & Mondo (A21): 17 botellas, $6,060.
with wo as (
  insert into public.wine_orders (restaurant_id, supplier_id, ordered_on)
  select r.id, s.id, date '2026-11-09'
  from (select id from public.restaurants where slug = 'olaf') r
  join public.suppliers s on s.restaurant_id = r.id and s.name = 'Terra & Mondo'
  where not exists (select 1 from public.wine_orders x where x.restaurant_id = r.id and x.ordered_on = date '2026-11-09')
  returning id, restaurant_id
)
-- received_at ya puesto: el stock sembrado ya cuenta estas botellas y el trigger 0009 no debe sumarlas otra vez.
insert into public.wine_order_lines (restaurant_id, wine_order_id, wine_id, qty, unit_cost, received_at)
select wo.restaurant_id, wo.id, w.id, v.qty, w.cost, timestamptz '2026-11-09 12:00-06'
from wo
cross join (values
  ('Pinot Grigio', 2),
  ('Trebbiano d''Abruzzo', 2),
  ('Pungirosa', 1),
  ('Montepulciano d''Abruzzo', 4),
  ('Negroamaro', 3),
  ('Haurio Chianti', 1),
  ('Rosso di Montalcino', 1),
  ('Violante', 3)
) as v(name, qty)
join public.wines w on w.restaurant_id = wo.restaurant_id and w.name = v.name;
