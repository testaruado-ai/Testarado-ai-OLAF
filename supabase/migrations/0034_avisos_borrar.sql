-- 0034 avisos: borrar desde la campana (Alex lo pidió y aprobó el 2026-11-20).
-- Borrar es esconder: la fila se queda para que unique (user_id, clave) no deje que el mismo recordatorio se vuelva a crear.
-- Cada quien esconde solo los suyos: la política notificaciones_update de 0017 ya lo limita a user_id = auth.uid().
alter table public.notificaciones add column borrada_at timestamptz;
grant update (borrada_at) on public.notificaciones to authenticated;
