-- 03 catálogo: cocina, limpieza y barra (PDF de Paco del 9 nov 2026, ortografía corregida). Fuente de cada columna en README.md.
-- Cada línea es nombre|unidad|mín|máx|proveedor. El orden de las líneas es el orden del PDF (columna sort).
-- Idempotente: no repite un producto con la misma área, sección y nombre.
with src(area, section, ord, body) as (values
  ('cocina', 'Almacén', 0, $q$
Spaghetti “De Cecco”|pz|||
Rigatoni “De Cecco”|pz|||
Arroz arbóreo “Scotti” 1 kg|kg|||
Soletas “Balocco” 400 g|paq|||
Jarabe sabor maple “Member’s Mark” 1.2 kg|botella|||
Chocolate blanco “Turín” 1 kg|pz|||
Pimiento morrón en salmuera “San Miguel” 2.85 kg|bolsa|||
Latas de corazón de alcachofa|pz|||
Latas grandes de jitomate pelado “Cirio”|latas|||
Azafrán frasco “La Pasiega”|frasco|||
Alcaparra nonpareil “Zaphron” 900 g|pz|||
Mostaza “French’s”|pz|||
Salsa de soya “Kikkoman” 1.89 L|pz|||
Aceite 1-2-3 galón (3.879 L)|galones|||
Aceite de oliva “Member’s Mark” 3 L|pz|||
Aceite de oliva aceituna arbosana “Olivo del cielo”|pz|||
Aceite de trufa negra “Zafron” 250 ml|pz|||
Balsámico “Carandini”|pz|||
Caldo de pollo “Gallina blanca”|pz|||
Vino tinto “Viña Maipo”|pz|||
Vino rosado “Viña Maipo”|botellas|||
Vinagre blanco “Clemente Jacques”|L|||
Sal yodada fluorada “La Fina”|kg|||
Maldon escamas de sal|paq|||
Azúcar glass “Zulka”|pz|||
Azúcar refinada “Zulka”|pz|||
Miel|pz|||
Harina “San Blas”|kg|||
Sémola rimacinata “Stagioni”|pz|||
Panko a granel|kg|||
Levadura “Tradi Pan”|pz|||
Xantana “Deiman”|pz|||
Vinagre de vino tinto|pz|||
Lata de frijoles “grande”|pz|||
Vainilla|pz|||
Granola|pz|||
Polvo para hornear|pz|||
$q$),
  ('cocina', 'Secos', 1, $q$
Pistache “Nuts”|kg|||
Nuez de la India sin sal|g|||
Macadamia entera|g|||
Chile chiltepín|pz|||
Chile morita|pz|||
Chile guajillo|g|||
Chile de árbol|pz|||
Chile puya|pz|||
Hojas de laurel|pz|||
Piloncillo|pz|||
Pimienta negra|pz|||
Frijol bayo|kg|||
Frijol negro|pz|||
Canela molida|pz|||
Orégano|pz|||
Romero|pz|||
Arroz|pz|||
Tortilla de maíz|kg|||
Sopas|pz|||
$q$),
  ('cocina', 'Materias primas', 2, $q$
Vitafilm|pz|||
Rollo de toallas azules “Scott”|pz|||
Servitoalla blanca|caja|||
Tazón plástico de 1 L|paq|||
Tazón plástico de 1/2 L|pz|||
Tazón plástico de 1/4 L|pz|||
Tapas para tazón plástico|paq|||
Rollo de bolsa de 1 kg|paq|||
Rollo de polipapel|pz|||
Paquete de bolsas de camiseta color café|pz|||
Mangas pasteleras|pz|||
Papel aluminio delgado 100 m|pz|||
Manta de cielo|pz|||
Guantes negros de nitrilo talla M|caja|||
Domo grande|pz|||
Domo chico|pz|||
$q$),
  ('cocina', 'Lácteos y charcutería', 3, $q$
Queso ricotta “Belgioioso” 2.26 kg|pz|||
Queso mascarpone “Belgioioso” 2.226 kg|pz|||
Queso feta “Laclette” 200 g|paq|||
Queso enchilado o cotija|pz|||
Queso mozzarella “Remo’s”|paq|||
Crema para batir “Anchor”|L|||
Parmigiano Reggiano “Zanetti”|pz|||
Mortadela con pistache|g|||
Yogurt griego “Yoplait”|L|||
Mantequilla “Anchor”|bloque|||
Crema|pz|||
$q$),
  ('cocina', 'Verduras', 4, $q$
Ajo|g|||Regi
Apio|pz|||Regi
Berenjena|pz|||Regi
Cebolla blanca|kg|||Regi
Cebolla morada|kg|||Regi
Cebolla cambray|ramos grandes|||Regi
Coliflor|pz|||Regi
Elotes|pz|||Regi
Flor de calabaza|ramo grande|||Regi
Limón verde sin semilla|kg|||Regi
Limón eureka|kg|||Regi
Jitomate guaje|kg|||Regi
Jitomate cherry|domos grandes|||Regi
Papa russet|pz|||Regi
Albahaca italiana|kg|||Regi
Arúgula baby|pz|||Regi
Betabel sangre de toro|kg|||Regi
Betabel candy|kg|||Regi
Betabel golden|kg|||Regi
Epazote|pz|||Regi
Cilantro|pz|||Regi
Perejil|pz|||Regi
Habanero|pz|||Regi
Chile verde|g|||Regi
Zanahoria|kg|||Regi
Romero|pz|||Regi
Brote de rábano|domo|||Regi
Brote de zanahoria|domo|||Regi
Cilantro criollo|g|||Regi
Cebollitas en vinagre “Campoamor”|pz|||Regi
Pepino persa|pz|||Regi
Cebollín|pz|||Regi
Tomate|kg|||Regi
Aguacate|pz|||Regi
Pimiento verde|pz|||Regi
$q$),
  ('cocina', 'Hongos', 5, $q$
Cremini|kg|||
Shiitake|domos|||
Shimeji|de 130 g|||
$q$),
  ('cocina', 'Proteínas', 6, $q$
Huevo “San Juan”|domos|||
Guanciale “L’Antica”|paq|||
Chambarete de res|kg|||
Costilla de cerdo para el bikini|kg|||
Flat iron|pz|||
Pollo orgánico|charolas|||
Pechuga de pollo para desayunos|pz|||
Pulpo|pz|||
Atún|g|||
Kampachi|pz|||
$q$),
  ('cocina', 'Pan', 7, $q$
Focaccia|pz|||
Pan de caja brioche|pz|||
Plancha de brioche|pz|||
$q$),
  ('cocina', 'Otros', 8, $q$
Jabón Salvo líquido|pz|||
Trufa negra|pz|||
Encendedor|pz|||
Ácido muriático|pz|||
Cinta scotch blue para etiquetar|pz|||
Limpiador líquido Windex|pz|||
Alcohol del 96|pz|||
Trapos de color para cocina (limpieza profunda)|pz|||
Plumón negro Sharpie|pz|||
Rallador de queso|pz|||
Microplane|pz|||
$q$),
  ('limpieza', 'Limpieza', 9, $q$
Jabón Roma de 10 kg|pz|||
Limpiador en polvo Ajax Bicloro 582 g|paq|||
Trapos blancos tipo microfibra 36x36 cm|pz|||
Bolsa negra 120×90 cm (paq 1 kg)|pz|||
Bolsa negra 60×90 cm (paq 1 kg)|pz|||
Cloro Clorox 3.8 L|pz|||
Fibra de acero grande|pz|||
Fibra Scotch-Brite profesional P94 amarillo con verde|pz|||
Limpiador multiusos 5 L|pz|||
Escoba|pz|||
Trapeador|pz|||
Jalador|pz|||
Piedra pómez|pz|||
Papel higiénico Regio Luxury 32 pz|paq|||
Sanitas|caja|||
Jabón líquido para manos 1 L|pz|||
Manta de cielo|pz|||
Guantes para loza (mediano)|paq|||
Galón de desengrasante|pz|||
Trapos gruesos amarillos para secar loza|pz|||
$q$),
  ('barra', 'Mezcal', 10, $q$
Mezcal 400 Conejos|bt|1|1|
Mezcal Suspiros|bt|||
Mezcal Tierra Mestiza E|bt|||
Mezcal Tierra Mestiza T|bt|||
$q$),
  ('barra', 'Tequila', 11, $q$
Tequila Herradura Reposado|bt|1|1|
Tequila Don Julio Reposado|bt|1|1|
Tequila Reserva Platino|bt|1|1|
Tequila Reserva Añejo|bt|1|1|
Tequila Tradicional Plata|bt|1|2|
Tequila Reserva AC|bt|1|1|
Tequila 1800 Blanco|bt|1|1|
Tequila 7 Leguas Blanco|bt|1|1|
Tequila Cascahuín Blanco|bt|1|2|
Tequila Dobel Diamante|bt|1|1|
Tequila Don Julio 70|bt|||
$q$),
  ('barra', 'Gin', 12, $q$
Gin Beefeater Dry|bt|1|1|
Gin Bombay|bt|1|1|
Gin Tanqueray|bt|1|1|
Gin Hendrick's|bt|1|1|
Gin Diega|bt|2|3|
$q$),
  ('barra', 'Vodka', 13, $q$
Vodka Absolut Azul|bt|1|2|
Vodka Grey Goose|bt|1|1|
Vodka Stoli|bt|1|2|
Vodka Ketel One|bt|1|1|
$q$),
  ('barra', 'Whisky', 14, $q$
Whisky Chivas 12|bt|1|1|
Whisky Jameson|bt|1|1|
Whisky Maker's Mark|bt|1|1|
Whisky Glenlivet Founder's|bt|1|1|
Whisky Macallan 12|bt|1|1|
$q$),
  ('barra', 'Ron', 15, $q$
Ron Havana 7|bt|1|2|
Ron Zacapa 23|bt|1|1|
Ron Bacardí|bt|1|1|
$q$),
  ('barra', 'Licores', 16, $q$
Campari|bt|1|2|
Cinzano Dry|bt|1|1|
Cinzano Rosso|bt|1|2|
Carpano Rosso|bt|1|1|
Cointreau|bt|1|1|
Disaronno|bt|1|1|
Aperol|bt|2|3|
GT Germani|bt|2|4|
Chartreuse V|bt|1|1|
Chartreuse A|bt|1|1|
Chambord|bt|1|1|
Xila|bt|1|1|
Midori|bt|1|1|
Licor 43|bt|1|2|
Kahlúa|bt|1|1|
Lillet|bt|1|1|
Baileys|bt|1|1|
Ancho Reyes P|bt|1|1|
Martini Dry|bt|1|1|
Absenta|bt|1|1|
Flamingo cacao|bt|1|1|
Limoncello|bt|1|2|
Luxardo|bt|1|1|
Mandarine Napoleon|bt|1|1|
Fernet Branca|bt|1|1|
Ancho Reyes A|bt|1|1|
Martini Rosso|bt|1|1|
Cinzano Dulce|bt|1|2|
$q$),
  ('barra', 'Anís', 17, $q$
Chinchón Dulce|bt|1|1|
Daristi|bt|1|1|
$q$),
  ('barra', 'Coñac', 18, $q$
Hennessy V.S.O.P|bt|1|1|
$q$),
  ('barra', 'Vino espumoso', 19, $q$
Prosecco|bt|8|10|
$q$),
  ('barra', 'Vino tinto', 20, $q$
Cordero|bt|||
Casina Luisini|bt|||
La Merla|bt|||
Ripassa|bt|||
Amarone|bt|||
Casanova|bt|||
Barbera|bt|||
Negroamaro|bt|||
Ca del Baio|bt|||
Langhe Elio|bt|||
Oddero|bt|||
Resalso|bt|||
Bolla|bt|||
Valdicava|bt|||
Valentina|bt|||
Podere|bt|||
Cordero Mario|bt|||
Violante|bt|||
La Serena|bt|||
Haurio|bt|||
Inama|bt|||
$q$),
  ('barra', 'Vino blanco', 21, $q$
Vin Soave|bt|||
Valentina Pecorino|bt|||
Lupo|bt|||
Fosso|bt|||
Valentina Trebbiano|bt|||
Mousse Champa|bt|||
Olli|bt|||
Torini|bt|||
Ostrea|bt|||
Castello|bt|||
Verdicchio|bt|||
Cordero Katari|bt|||
Cordero Exergia|bt|||
Irrinia|bt|||
Vietti|bt|||
$q$),
  ('barra', 'Vino rosado', 22, $q$
Rose di Nerè|bt|||
Cordero Rame|bt|||
Pungirosa|bt|||
$q$),
  ('barra', 'Refrescos', 23, $q$
Topo Chico|pz|44|66|Artemio
Coca 355 ml|pz|12|24|Artemio
Coca Zero 355 ml|pz|12|24|Artemio
Coca Light 355 ml|pz|12|12|Artemio
Sprite 355 ml|pz|12|12|Artemio
Casa del Agua|pz|24|48|Casa del Agua
Sifón|pz|5|9|Artemio
Coca Light mini|pz|12|12|Artemio
Coca Zero mini|pz|12|12|Artemio
Coca mini|pz|12|12|Artemio
Mineral mini|pz|12|12|Artemio
Sprite Zero 355 ml|pz|12|12|Artemio
Mundet 355 ml|pz|12|12|Artemio
Quina 237 ml|pz|12|12|Artemio
Canada Dry|pz|||Artemio
$q$),
  ('barra', 'Abarrote', 24, $q$
Palillo de bambú|pz|1|2|Regi
Ajitadores|pz|1|2|Regi
Popotes|pz|1|2|Regi
Jugo de piña|pz|2|4|Regi
Jugo de manzana|pz|2|4|Regi
Jugo de arándano|pz|1|1|Regi
Miel de agave|pz|1|2|Regi
Tajín|pz|1|1|Regi
Sal|pz|||Regi
Salsa Inglesa|pz|1|1|Regi
Maggi|pz|1|1|Regi
Tabasco|pz|1|1|Regi
Aceitunas|pz|1|1|Regi
Jarabe natural|pz|3|7|Regi
Leche D|pz|2|4|Regi
Leche E|pz|2|4|Regi
Leche de almendra|pz|1|2|Regi
Leche de avena|pz|1|2|Regi
Lichi|pz|2|4|Regi
Café|pz|2|3|Regi
Clamato|pz|1|2|Regi
$q$),
  ('barra', 'Fruta y hierbas', 25, $q$
Limón|kg|||Regi
Limón amarillo|kg|||Regi
Naranja|kg|||Regi
Manzana verde|kg|||Regi
Jengibre|g|||Regi
Lemongrass|pz|||Regi
Piña|pz|||Regi
Hierbabuena|g|||Regi
Apio|pz|||Regi
Maracuyá|pz|||Regi
Blueberry|pz|||Regi
Frambuesa|pz|||Regi
Zarzamora|pz|||Regi
Menta|g|||Regi
Flores comestibles|pz|||Regi
$q$),
  ('barra', 'Cerveza', 26, $q$
Bohemia oscura|pz|12|24|
Bohemia clara|pz|24|63|
Heineken 0.0|pz|6|12|
$q$)
), filas as (
  select s.area, s.section, s.ord, t.n, string_to_array(t.line, '|') f
  from src s cross join lateral unnest(string_to_array(trim(both chr(10) from s.body), chr(10))) with ordinality as t(line, n)
)
insert into public.products (restaurant_id, area, section, name, unit, min_qty, max_qty, supplier_id, sort)
select r.id, f.area, f.section, f.f[1], f.f[2], nullif(f.f[3], '')::numeric, nullif(f.f[4], '')::numeric, s.id,
  row_number() over (partition by f.area order by f.ord, f.n)
from (select id from public.restaurants where slug = 'olaf') r
cross join filas f
left join public.suppliers s on s.restaurant_id = r.id and s.name = nullif(f.f[5], '')
where not exists (
  select 1 from public.products p
  where p.restaurant_id = r.id and p.area = f.area and p.section = f.section and p.name = f.f[1]
);
