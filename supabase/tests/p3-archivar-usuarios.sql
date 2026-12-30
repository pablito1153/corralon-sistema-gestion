-- P3 · R5 · archivado y reactivación de usuarios: permisos, alcance, sesiones, historial y auditoría. Base descartable.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
alter table auth.users add column if not exists banned_until timestamptz;
create table if not exists auth.sessions(id uuid primary key default gen_random_uuid(),user_id uuid not null);
do $t$
declare r jsonb;n int;u constant uuid='00000000-0000-0000-0000-000000000003';
begin
 insert into auth.sessions(user_id) values(u),(u);
 -- Administración (rol 2) y el propio vendedor no pueden archivar.
 perform pg_temp.login(2);
 begin perform public.business_archive_user(u,'Se fue de la empresa',true);raise exception '[R5] Administración archivó';exception when sqlstate '42501' then null;end;
 perform pg_temp.login(3);
 begin perform public.business_archive_user(u,'Quiero irme yo mismo',true);raise exception '[R5] el usuario se archivó solo';exception when sqlstate '42501' then null;end;
 -- El Dueño: motivo obligatorio, no a sí mismo.
 perform pg_temp.login(1);
 begin perform public.business_archive_user(u,'corto',true);raise exception '[R5] sin motivo';exception when sqlstate '22023' then null;end;
 begin perform public.business_archive_user('00000000-0000-0000-0000-000000000001','Intento archivarme a mí mismo',true);raise exception '[R5] se archivó el Dueño';exception when sqlstate '42501' then null;end;
 r=public.business_archive_user(u,'Dejó de trabajar en el corralón',true);
 if (select activo from public.perfiles where id=u) or (select banned_until from auth.users where id=u) is null then raise exception '[R5] no quedó archivado';end if;
 select count(*) into n from auth.sessions where user_id=u;if n<>0 then raise exception '[R5] quedaron sesiones vigentes';end if;
 if not exists(select 1 from public.auditoria where tabla='perfiles' and registro=u::text and accion='usuario.archivar') then raise exception '[R5] sin auditoría';end if;
 -- El historial comercial de ese usuario sigue intacto (el perfil no se borra).
 if not exists(select 1 from public.perfiles where id=u) then raise exception '[R5] se perdió el perfil';end if;
 -- Reactivación controlada.
 perform public.business_archive_user(u,'Vuelve a trabajar en el corralón',false);
 if not (select activo from public.perfiles where id=u) or (select banned_until from auth.users where id=u) is not null then raise exception '[R5] no se reactivó';end if;
 -- Alcance por sucursal: un Administrador general limitado a la sucursal «qa» no archiva cuentas de otras sucursales ni con acceso a todas.
 insert into auth.users(id,email) values('00000000-0000-0000-0000-000000000006','adm@qa.invalid'),('00000000-0000-0000-0000-000000000007','otra@qa.invalid'),('00000000-0000-0000-0000-000000000008','todas@qa.invalid') on conflict do nothing;
 insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values
  ('00000000-0000-0000-0000-000000000006','Admin QA','adm@qa.invalid','admin_general',false,true),
  ('00000000-0000-0000-0000-000000000007','Otra sucursal QA','otra@qa.invalid','vendedor_pos',false,true),
  ('00000000-0000-0000-0000-000000000008','Todas QA','todas@qa.invalid','vendedor_pos',true,true);
 insert into public.usuario_sucursales values('00000000-0000-0000-0000-000000000006','qa'),('00000000-0000-0000-0000-000000000007','other');
 perform pg_temp.login(6);
 begin perform public.business_archive_user('00000000-0000-0000-0000-000000000007','Intento fuera de alcance',true);raise exception '[R5] archivó a alguien de otra sucursal';exception when sqlstate '42501' then null;end;
 begin perform public.business_archive_user('00000000-0000-0000-0000-000000000008','Intento con acceso a todas',true);raise exception '[R5] archivó a alguien con todas las sucursales';exception when sqlstate '42501' then null;end;
 perform public.business_archive_user(u,'Dentro de su alcance, sucursal qa',true);
 if (select activo from public.perfiles where id=u) then raise exception '[R5] no archivó dentro del alcance';end if;
 -- Un Administrador general no archiva a otro Administrador general.
 begin perform public.business_archive_user('00000000-0000-0000-0000-000000000006','Intento sobre sí mismo',true);raise exception '[R5] se archivó a sí mismo';exception when sqlstate '42501' then null;end;
end $t$;
rollback;
select 'p3-archivar-usuarios: OK' as resultado;
