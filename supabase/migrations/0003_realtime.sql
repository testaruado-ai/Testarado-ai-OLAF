-- 0003 realtime: tablas "en vivo" de la spec 6.3. Realtime respeta RLS (select de cada tabla).
alter publication supabase_realtime add table public.order_items, public.shortages, public.inventory_counts, public.packs;
