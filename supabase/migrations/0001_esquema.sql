-- 0001 esquema: tablas de la spec 6.3. RLS y grants van en 0002.
-- Las FK a tablas hijas son compuestas (x_id, restaurant_id): una fila nunca apunta a otro restaurante.

create schema if not exists private;

create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  brand jsonb not null default '{}',
  modules text[] not null default '{}',
  settings jsonb not null default '{"tip_pct":0.10,"wine_rounding_step":5,"timezone":"America/Mexico_City","week_start":"monday","closed_weekdays":[1]}',
  created_at timestamptz not null default now()
);

create table public.memberships (
  user_id uuid not null references auth.users(id) on delete cascade,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  role text not null check (role in ('dueno', 'jefe', 'personal')),
  areas text[] not null default '{}',
  display_name text,
  created_at timestamptz not null default now(),
  primary key (user_id, restaurant_id)
);
create index on public.memberships (restaurant_id);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  notes text,
  created_at timestamptz not null default now(),
  unique (id, restaurant_id)
);
create index on public.suppliers (restaurant_id);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  area text not null check (area in ('cocina', 'limpieza', 'barra')),
  section text,
  name text not null,
  unit text not null,
  purchase_unit text,
  units_per_purchase numeric(10,2) not null default 1 check (units_per_purchase > 0),
  min_qty numeric(10,2),
  max_qty numeric(10,2),
  supplier_id uuid,
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, restaurant_id),
  foreign key (supplier_id, restaurant_id) references public.suppliers(id, restaurant_id) on delete set null (supplier_id)
);
create index on public.products (restaurant_id);
create index on public.products (supplier_id);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  week_start date not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (restaurant_id, week_start),
  unique (id, restaurant_id)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null,
  product_id uuid not null,
  qty numeric(10,2) not null default 0 check (qty >= 0),
  unit text,
  status text not null default 'pendiente' check (status in ('pendiente', 'pedido', 'recibido')),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (order_id, restaurant_id) references public.orders(id, restaurant_id) on delete cascade,
  foreign key (product_id, restaurant_id) references public.products(id, restaurant_id)
);
create index on public.order_items (restaurant_id);
create index on public.order_items (order_id);
create index on public.order_items (product_id);
create trigger set_updated_at before update on public.order_items
  for each row execute function private.set_updated_at();

create table public.shortages (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  area text not null,
  product_id uuid,
  description text not null,
  qty numeric(10,2),
  status text not null default 'capturado' check (status in ('capturado', 'aprobado', 'resuelto')),
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (product_id, restaurant_id) references public.products(id, restaurant_id) on delete set null (product_id)
);
create index on public.shortages (restaurant_id);
create index on public.shortages (product_id);
create trigger set_updated_at before update on public.shortages
  for each row execute function private.set_updated_at();

create table public.inventory_counts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  product_id uuid not null,
  counted_on date not null default current_date,
  bottles integer not null default 0 check (bottles >= 0),
  points numeric(3,1) not null default 0 check (points between 0 and 0.9),
  counted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (product_id, restaurant_id) references public.products(id, restaurant_id) on delete cascade
);
create index on public.inventory_counts (restaurant_id);
create index on public.inventory_counts (product_id, counted_on desc);

create table public.sales_days (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  day date not null,
  cash numeric(12,2) not null default 0,
  cash_tips numeric(12,2) not null default 0,
  debit numeric(12,2) not null default 0,
  credit numeric(12,2) not null default 0,
  created_at timestamptz not null default now(),
  unique (restaurant_id, day)
);

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  area text,
  monthly_salary numeric(12,2) not null default 0,
  fixed_weekly numeric(12,2),
  gets_tips boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, restaurant_id)
);
create index on public.staff (restaurant_id);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  staff_id uuid not null,
  day date not null,
  points numeric(3,1) not null check (points in (0, 0.5, 1)),
  created_at timestamptz not null default now(),
  unique (staff_id, day),
  foreign key (staff_id, restaurant_id) references public.staff(id, restaurant_id) on delete cascade
);
create index on public.attendance (restaurant_id);

create table public.wines (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  denomination text,
  abv numeric(4,1),
  vintage integer,
  winery text,
  color text,
  supplier_id uuid,
  cost numeric(12,2) not null default 0,
  bottle_price_override numeric(12,2),
  glass_price numeric(12,2),
  on_list boolean not null default true,
  is_new boolean not null default false,
  stock numeric(10,2) not null default 0,
  created_at timestamptz not null default now(),
  unique (id, restaurant_id),
  foreign key (supplier_id, restaurant_id) references public.suppliers(id, restaurant_id) on delete set null (supplier_id)
);
create index on public.wines (restaurant_id);
create index on public.wines (supplier_id);

create table public.wine_orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  supplier_id uuid,
  ordered_on date not null default current_date,
  created_at timestamptz not null default now(),
  unique (id, restaurant_id),
  foreign key (supplier_id, restaurant_id) references public.suppliers(id, restaurant_id) on delete set null (supplier_id)
);
create index on public.wine_orders (restaurant_id);
create index on public.wine_orders (supplier_id);

create table public.wine_order_lines (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  wine_order_id uuid not null,
  wine_id uuid not null,
  qty numeric(10,2) not null check (qty > 0),
  unit_cost numeric(12,2) not null default 0,
  created_at timestamptz not null default now(),
  foreign key (wine_order_id, restaurant_id) references public.wine_orders(id, restaurant_id) on delete cascade,
  foreign key (wine_id, restaurant_id) references public.wines(id, restaurant_id)
);
create index on public.wine_order_lines (restaurant_id);
create index on public.wine_order_lines (wine_order_id);
create index on public.wine_order_lines (wine_id);

create table public.packs (
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  day date not null,
  service text not null check (service in ('desayuno', 'comida', 'cena')),
  people integer not null default 0 check (people >= 0),
  reservations integer not null default 0 check (reservations >= 0),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (restaurant_id, day, service)
);
create trigger set_updated_at before update on public.packs
  for each row execute function private.set_updated_at();
