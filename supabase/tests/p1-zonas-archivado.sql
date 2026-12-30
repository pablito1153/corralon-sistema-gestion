-- R19 · una zona archivada no se asigna a clientes, entregas ni obras nuevos; lo ya asignado se conserva.
\i tests/sql/p0-helpers.sql
begin;
do $t$
begin
 insert into public.zonas_entrega(id,nombre,rural,flete_fijo,km_default) values('zq','Zona QA',false,2500,0),('zb','Barrio',false,0,0) on conflict(id) do nothing;
 insert into public.clientes(id,nombre,limite_credito,zona_id) values('cz1','Cliente en zona QA',0,'zq'),('cz2','Otro cliente',0,'zq');
 update public.zonas_entrega set activa=false where id='zq';
 -- Lo existente no cambia y se puede seguir editando sin tocar la zona.
 update public.clientes set nombre='Cliente renombrado' where id='cz1';
 if (select zona_id from public.clientes where id='cz1')<>'zq' then raise exception '[R19] se perdió la zona histórica';end if;
 begin insert into public.clientes(id,nombre,limite_credito,zona_id) values('cz3','Nuevo',0,'zq');raise exception '[R19] se asignó una zona archivada a un cliente nuevo';exception when sqlstate '22023' then null;end;
 begin update public.clientes set zona_id='zq' where id='cz2' and false;exception when others then null;end;
 update public.clientes set zona_id='zb' where id='cz2';
 begin update public.clientes set zona_id='zq' where id='cz2';raise exception '[R19] se reasignó a una zona archivada';exception when sqlstate '22023' then null;end;
 -- Reactivar permite volver a usarla.
 update public.zonas_entrega set activa=true where id='zq';
 update public.clientes set zona_id='zq' where id='cz2';
end $t$;
rollback;
select 'p1-zonas-archivado: OK' as resultado;
