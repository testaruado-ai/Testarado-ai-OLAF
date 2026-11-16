-- 04 pedido de la semana del 2026-11-09: 119 renglones de A19; los 42 de A20 quedan pendientes y el resto recibidos.
-- Cada línea es nombre|cantidad|unidad y se liga al producto por (área, nombre).
with src(area, status, body) as (values
  ('cocina', 'recibido', $q$
Arroz arbóreo “Scotti” 1 kg|1|kg
Pimiento morrón en salmuera “San Miguel” 2.85 kg|1|bolsa
Latas de corazón de alcachofa|3|pz
Azafrán frasco “La Pasiega”|1|frasco
Salsa de soya “Kikkoman” 1.89 L|1|pz
Aceite 1-2-3 galón (3.879 L)|2|galones
Maldon escamas de sal|1|paq
Panko a granel|1|kg
Vainilla|1|pz
Polvo para hornear|1|pz
Nuez de la India sin sal|500|g
Macadamia entera|750|g
Chile guajillo|200|g
Frijol bayo|1|kg
Vitafilm|1|pz
Rollo de toallas azules “Scott”|3|pz
Servitoalla blanca|1|caja
Tazón plástico de 1 L|2|paq
Tapas para tazón plástico|1|paq
Rollo de bolsa de 1 kg|1|paq
Mangas pasteleras|3|pz
Papel aluminio delgado 100 m|1|pz
Domo chico|10|pz
Queso ricotta “Belgioioso” 2.26 kg|1|pz
Queso feta “Laclette” 200 g|3|paq
Crema para batir “Anchor”|2|L
Yogurt griego “Yoplait”|1|L
Mantequilla “Anchor”|1|bloque
Ajo|750|g
Apio|1|pz
Berenjena|3|pz
Cebolla blanca|3|kg
Cebolla morada|2|kg
Cebolla cambray|2|ramos grandes
Coliflor|1|pz
Elotes|10|pz
Flor de calabaza|1|ramo grande
Limón verde sin semilla|4|kg
Limón eureka|4|kg
Jitomate guaje|5|kg
Albahaca italiana|1.5|kg
Betabel sangre de toro|4|kg
Betabel candy|4|kg
Betabel golden|4|kg
Chile verde|500|g
Zanahoria|1|kg
Brote de rábano|1|domo
Brote de zanahoria|1|domo
Cilantro criollo|50|g
Pepino persa|4|pz
Tomate|2|kg
Aguacate|3|pz
Cremini|1|kg
Shiitake|6|domos
Chambarete de res|1|kg
$q$),
  ('cocina', 'pendiente', $q$
Soletas “Balocco” 400 g|3|paq
Jarabe sabor maple “Member’s Mark” 1.2 kg|1|botella
Latas grandes de jitomate pelado “Cirio”|2|latas
Aceite de trufa negra “Zafron” 250 ml|1|pz
Balsámico “Carandini”|1|pz
Vino rosado “Viña Maipo”|2|botellas
Vinagre blanco “Clemente Jacques”|2|L
Sal yodada fluorada “La Fina”|2|kg
Harina “San Blas”|4|kg
Pistache “Nuts”|2|kg
Tortilla de maíz|2|kg
Guantes negros de nitrilo talla M|1|caja
Queso mozzarella “Remo’s”|4|paq
Parmigiano Reggiano “Zanetti”|5|pz
Mortadela con pistache|500|g
Jitomate cherry|2|domos grandes
Shimeji|5|de 130 g
Huevo “San Juan”|2|domos
Guanciale “L’Antica”|7|paq
Costilla de cerdo para el bikini|5|kg
Pollo orgánico|4|charolas
Atún|300|g
Focaccia|3|pz
Pan de caja brioche|1|pz
Plancha de brioche|1|pz
$q$),
  ('limpieza', 'recibido', $q$
Limpiador en polvo Ajax Bicloro 582 g|2|paq
Bolsa negra 120×90 cm (paq 1 kg)|2|pz
Bolsa negra 60×90 cm (paq 1 kg)|2|pz
Cloro Clorox 3.8 L|3|pz
Fibra de acero grande|3|pz
Limpiador multiusos 5 L|1|pz
Papel higiénico Regio Luxury 32 pz|1|paq
Jabón líquido para manos 1 L|1|pz
$q$),
  ('limpieza', 'pendiente', $q$
Sanitas|1|caja
Guantes para loza (mediano)|2|paq
Trapos gruesos amarillos para secar loza|2|pz
$q$),
  ('barra', 'pendiente', $q$
Mezcal Suspiros|1|bt
Tequila Tradicional Plata|1|bt
Vodka Absolut Azul|1|bt
Flamingo cacao|1|bt
Topo Chico|3|pz
Coca Zero 355 ml|12|pz
Sprite 355 ml|12|pz
Casa del Agua|4|pz
Bohemia oscura|36|pz
Bohemia clara|36|pz
Heineken 0.0|12|pz
Leche D|1|caja
Leche E|1|caja
Café|2|pz
$q$),
  ('barra', 'recibido', $q$
Jugo de piña|1|pz
Lichi|3|pz
Limón|10|kg
Limón amarillo|3|kg
Naranja|2|kg
Manzana verde|1|kg
Jengibre|100|g
Lemongrass|1|pz
Piña|1|pz
Maracuyá|2|pz
Blueberry|3|pz
Frambuesa|3|pz
Zarzamora|3|pz
Menta|100|g
$q$)
), filas as (
  select s.area, s.status, string_to_array(t.line, '|') f
  from src s cross join lateral unnest(string_to_array(trim(both chr(10) from s.body), chr(10))) as t(line)
), o as (
  insert into public.orders (restaurant_id, week_start)
  select id, date '2026-11-09' from public.restaurants where slug = 'olaf'
  on conflict (restaurant_id, week_start) do update set week_start = excluded.week_start
  returning id, restaurant_id
)
insert into public.order_items (restaurant_id, order_id, product_id, qty, unit, status)
select o.restaurant_id, o.id, p.id, f.f[2]::numeric, f.f[3], f.status
from o
cross join filas f
join public.products p on p.restaurant_id = o.restaurant_id and p.area = f.area and p.name = f.f[1]
where not exists (select 1 from public.order_items i where i.order_id = o.id and i.product_id = p.id);
