-- 0032 uva de los vinos (OK general de Alex del 2026-11-19, después de revisión).
alter table public.wines add column if not exists grape text
  check (grape is null or char_length(grape) between 1 and 120);
