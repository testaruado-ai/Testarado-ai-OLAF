-- 01 restaurante: Olaf Osteria con su marca, módulos y ajustes (los de por defecto más "demo": true).
insert into public.restaurants (slug, name, brand, modules, settings)
values (
  'olaf',
  'Olaf Osteria',
  '{"primary":"#504A2C","cream":"#E5E1D8","logo_url":"/brand/olaf/logotipo.png","isotype_url":"/brand/olaf/isotipo.png","icon_url":"/brand/olaf/icon-180.png","billing_email":"facturas@olaf.mx","address":"Liverpool 92, Juárez, Cuauhtémoc, 06600, Ciudad de México","phone":"56 1307 5124","email":"contacto@olaf.mx"}',
  array['inicio','pedido','faltantes','horarios','barra','vinos','finanzas','ajustes'],
  '{"tip_pct":0.12,"falta_descanso":true,"wine_rounding_step":5,"timezone":"America/Mexico_City","week_start":"monday","closed_weekdays":[1],"demo":true}'
)
on conflict (slug) do update
  set name = excluded.name, brand = excluded.brand, modules = excluded.modules, settings = excluded.settings;
