-- 08 usuarios del demo. __DEMO_PASSWORD__ es un marcador: se sustituye al ejecutar con el valor de DEMO_PASSWORD
-- de plataforma/.env.local. Nunca se guarda la contraseña real en este archivo.
with v as (
  select * from (values
    ('andres@olaf.demo',        'Andrés',          'dueno',   '{cocina,limpieza,barra,sala}'::text[]),
    ('paco@olaf.demo',          'Paco',            'jefe',    '{cocina,limpieza}'::text[]),
    ('cristian@olaf.demo',      'Cristian',        'jefe',    '{barra}'::text[]),
    ('edras@olaf.demo',         'Edras',           'personal','{cocina}'::text[]),
    ('soporte@testarudo.demo',  'Soporte Testarudo','dueno',  '{}'::text[])
  ) as t(email, display_name, role, areas)
),
nuevos as (
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  )
  select '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', v.email,
    extensions.crypt('__DEMO_PASSWORD__', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(),
    '', '', '', '', '', '', '', ''
  from v
  where not exists (select 1 from auth.users u where u.email = v.email)
  returning id, email
),
identidades as (
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  select n.id::text, n.id, jsonb_build_object('sub', n.id::text, 'email', n.email, 'email_verified', true), 'email', now(), now(), now()
  from nuevos n
)
insert into public.memberships (user_id, restaurant_id, role, areas, display_name, username)
select n.id, (select id from public.restaurants where slug = 'olaf'), v.role, v.areas, v.display_name, split_part(v.email, '@', 1)
from nuevos n join v on v.email = n.email
on conflict (user_id, restaurant_id) do nothing;

-- Liga a Paco, Cristian y Edras con su ficha de equipo (misma regla que la migracion 0013).
update public.staff s set user_id = m.user_id
from public.memberships m
where s.user_id is null and m.restaurant_id = s.restaurant_id and m.display_name = s.name
  and m.role in ('jefe', 'personal') and s.active and s.name in ('Paco', 'Cristian', 'Edras');
