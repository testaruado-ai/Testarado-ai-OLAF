-- 05 conteo de barra del 2026-11-08: BT (botellas o piezas) y PT (puntos, 0 a 0.9) del PDF de barra.
-- Cada línea es nombre|BT|PT. Los productos sin valor en el PDF no llevan renglón (la interfaz muestra "Sin conteo").
with filas as (
  select string_to_array(t.line, '|') f
  from unnest(string_to_array(trim(both chr(10) from $q$
Mezcal 400 Conejos|0|0.1
Mezcal Suspiros|1|0.8
Mezcal Tierra Mestiza E|1|0
Mezcal Tierra Mestiza T|0|0.8
Tequila Herradura Reposado|0|0.6
Tequila Don Julio Reposado|0|0.5
Tequila Reserva Platino|0|0.1
Tequila Reserva Añejo|0|0.9
Tequila Tradicional Plata|0|0.3
Tequila Reserva AC|0|0.4
Tequila 1800 Blanco|0|0.8
Tequila 7 Leguas Blanco|0|0.9
Tequila Cascahuín Blanco|0|0.7
Tequila Dobel Diamante|1|0.1
Gin Beefeater Dry|2|0
Gin Bombay|1|0.3
Gin Tanqueray|1|0
Gin Hendrick's|0|0.6
Gin Diega|2|0.8
Vodka Absolut Azul|0|0.5
Vodka Grey Goose|1|0.1
Vodka Stoli|0|0.7
Vodka Ketel One|0|0.5
Whisky Chivas 12|1|0
Whisky Jameson|0|0.9
Whisky Maker's Mark|0|0.8
Whisky Glenlivet Founder's|0|0.7
Whisky Macallan 12|0|0.7
Ron Havana 7|1|0.5
Ron Zacapa 23|0|0.8
Ron Bacardí|0|0.4
Campari|0|0.8
Cinzano Dry|0|0.1
Cinzano Rosso|1|0.6
Carpano Rosso|0|0.5
Cointreau|0|0.7
Disaronno|0|0.9
Aperol|1|0.8
GT Germani|3|0
Chartreuse V|0|0.9
Chartreuse A|0|0.6
Chambord|0|0.4
Xila|0|0.3
Midori|0|0.8
Licor 43|1|0.5
Kahlúa|0|0.5
Lillet|0|0.5
Baileys|0|0.9
Ancho Reyes P|0|0.7
Martini Dry|0|0.6
Absenta|0|0.3
Flamingo cacao|0|0.3
Limoncello|1|0.6
Luxardo|0|0.8
Mandarine Napoleon|0|0.9
Fernet Branca|0|0.3
Ancho Reyes A|0|0.3
Martini Rosso|1|0
Cinzano Dulce|2|0
Chinchón Dulce|1|0.1
Daristi|0|0.8
Prosecco|9|0
Cordero|5|0
Casina Luisini|2|0
La Merla|1|0
Ripassa|2|0
Amarone|1|0
Casanova|0|0
Barbera|1|0
Negroamaro|0|0.6
Ca del Baio|1|0
Langhe Elio|0|0
Valdicava|1|0
Valentina|0|0
Podere|0|0
Cordero Mario|2|0
Violante|1|0.4
La Serena|2|0
Haurio|3|0
Inama|2|0
Valentina Pecorino|1|0
Lupo|1|0
Fosso|1|0
Valentina Trebbiano|5|0.6
Mousse Champa|1|0
Olli|2|0
Torini|0|0
Ostrea|1|0
Castello|3|0
Verdicchio|0|0
Cordero Katari|3|0
Cordero Exergia|2|0
Irrinia|2|0
Vietti|1|0
Rose di Nerè|0|0
Cordero Rame|2|0
Pungirosa|2|0
Topo Chico|40|0
Coca 355 ml|19|0
Coca Zero 355 ml|9|0
Coca Light 355 ml|14|0
Sprite 355 ml|7|0
Casa del Agua|28|0
Sifón|14|0
Coca Light mini|11|0
Coca Zero mini|15|0
Coca mini|8|0
Mineral mini|14|0
Sprite Zero 355 ml|12|0
Mundet 355 ml|9|0
Quina 237 ml|7|0
Canada Dry|4|0
Palillo de bambú|1|0
Ajitadores|1|0
Popotes|1|0
Jugo de piña|2|0
Jugo de manzana|2|0
Jugo de arándano|1|0
Miel de agave|1|0
Tajín|1|0
Salsa Inglesa|1|0
Maggi|1|0
Tabasco|1|0
Aceitunas|1|0
Jarabe natural|6|0
Leche D|2|0
Leche de almendra|0|0
Leche de avena|1|0
Lichi|0|0
Café|1|0
Clamato|1|0
Limón|3|0
Limón amarillo|1|0
Naranja|0|0
Manzana verde|0|0
Piña|0|0
Apio|0|0
Maracuyá|0|0
Blueberry|1|0
Frambuesa|1|0
Zarzamora|1|0
Menta|0|0
Flores comestibles|1|0
Bohemia oscura|7|0
Bohemia clara|7|0
Heineken 0.0|0|0
$q$), chr(10))) as t(line)
)
insert into public.inventory_counts (restaurant_id, product_id, counted_on, bottles, points)
select p.restaurant_id, p.id, date '2026-11-08', f.f[2]::integer, f.f[3]::numeric
from (select id from public.restaurants where slug = 'olaf') r
cross join filas f
join public.products p on p.restaurant_id = r.id and p.area = 'barra' and p.name = f.f[1]
where not exists (
  select 1 from public.inventory_counts c where c.product_id = p.id and c.counted_on = date '2026-11-08'
);
