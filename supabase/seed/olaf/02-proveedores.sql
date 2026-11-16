-- 02 proveedores: tabla de la sección 5.7 de la documentación. Sin contacto = no mencionado.
insert into public.suppliers (restaurant_id, name, phone, email, notes)
select r.id, v.name, v.phone, v.email, v.notes
from (select id from public.restaurants where slug = 'olaf') r
cross join (values
  ('Terra & Mondo', null, 'yan.perez@terraemondo.com', 'Vinos italianos (lista Italia)'),
  ('La Castellana', null, null, 'Vino (recibo de compra)'),
  ('ProEpta', null, null, 'Cristalería'),
  ('Casa del Agua', '+52 55 3488 6548', null, 'Agua embotellada. Contacto: Indi'),
  ('Artemio', '+52 55 3451 0704', null, 'Topo Chico, agua con gas, "ligues" de refrescos y sifones para bateo'),
  ('Francisco', '+52 56 3609 0354', null, 'Hielo de emergencia'),
  ('Hielo Swiz', '+52 595 113 4143', null, 'Hielo normal. Contacto: Juan'),
  ('Regi', '+52 55 2561 6484', null, 'Frutas, verduras y abarrotes'),
  ('Mis Ingredientes', null, null, 'Insumos'),
  ('City Market', null, null, 'Insumos'),
  ('CELCA Licores', null, null, 'Licores'),
  ('Pan Calientito', null, null, 'Pan'),
  ('Exploradores de Café', null, null, 'Café'),
  ('Bebify', null, null, 'Bebidas'),
  ('Sumesa y Seven', null, null, 'Insumos de cocina')
) as v(name, phone, email, notes)
where not exists (select 1 from public.suppliers s where s.restaurant_id = r.id and s.name = v.name);
