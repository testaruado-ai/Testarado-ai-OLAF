-- 0007 vino_costo_opcional: hay vinos de la carta cuyo costo aún no se conoce; cost pasa a ser opcional.
alter table public.wines alter column cost drop not null;
