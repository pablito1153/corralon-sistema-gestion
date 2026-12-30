drop index if exists public.empleados_usuario_id_uidx;
alter table public.empleados drop column if exists usuario_id;
