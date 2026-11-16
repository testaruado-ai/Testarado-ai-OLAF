-- 0011 horarios: mismo endurecimiento que las demás tablas (0002) y updated_at automático.

-- Supabase le da a authenticated también TRUNCATE, REFERENCES y TRIGGER: se quita todo y se da solo lo necesario.
revoke all on public.shifts from authenticated;
grant select, insert, update, delete on public.shifts to authenticated;

create trigger set_updated_at before update on public.shifts
  for each row execute function private.set_updated_at();
