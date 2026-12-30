-- R6 · un usuario se vincula a un solo empleado; el vínculo es opcional y no se crea solo.
\i tests/sql/p0-helpers.sql
begin;
do $t$
declare u constant uuid='00000000-0000-0000-0000-000000000003';
begin
 if (select count(*) from public.empleados where usuario_id is not null)<>0 then raise exception '[R6] no debe vincular a nadie por su cuenta';end if;
 insert into public.empleados(id,nombre,puesto,sucursal,activo,usuario_id) values('e1','Empleado 1','Operario','qa',true,u);
 begin
  insert into public.empleados(id,nombre,puesto,sucursal,activo,usuario_id) values('e2','Empleado 2','Operario','qa',true,u);
  raise exception '[R6] un usuario quedó vinculado a dos empleados';
 exception when unique_violation then null;end;
 insert into public.empleados(id,nombre,puesto,sucursal,activo) values('e3','Sin usuario','Operario','qa',true),('e4','Sin usuario 2','Operario','qa',true);
 begin delete from public.perfiles where id=u;raise exception '[R6] se borró un usuario vinculado';exception when restrict_violation or foreign_key_violation then null;end;
end $t$;
rollback;
select 'p3-empleado-usuario: OK' as resultado;
