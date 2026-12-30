-- P3 · R6 · Vínculo opcional entre un usuario (perfil) y un empleado, para que quien tiene usuario también figure en
-- Asistencia y sueldos sin duplicar personas. No vincula a nadie automáticamente: las 9 personas / 7 empleados actuales
-- se vinculan a mano con aprobación. Aditiva y reversible; no cambia ningún dato existente.
alter table public.empleados add column if not exists usuario_id uuid references public.perfiles(id) on delete restrict;
create unique index if not exists empleados_usuario_id_uidx on public.empleados(usuario_id) where usuario_id is not null;

update business_internal.models set definition=jsonb_set(definition,'{columns,usuarioId}','{"type":"uuid","column":"usuario_id"}'::jsonb)
 where table_name='empleados' and not (definition->'columns') ? 'usuarioId';
