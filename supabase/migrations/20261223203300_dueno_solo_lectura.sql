-- 23/12/2026 · Rol «Dueño (solo lectura)»: ve todo lo que ve el Dueño y puede preparar ventas, pero no modifica nada más.
-- La lectura se amplía en business_can / load_tables; la escritura se corta en un solo lugar: commit_business_operation.
create or replace function pg_temp.patch_function(signature text,replacements text[]) returns void language plpgsql as $$
declare d text=pg_get_functiondef(signature::regprocedure);i int;
begin
 for i in 1..array_length(replacements,1) by 2 loop
  if position(replacements[i] in d)=0 then raise exception 'Patrón no encontrado en %: %',signature,replacements[i];end if;
  if (length(d)-length(replace(d,replacements[i],'')))<>length(replacements[i]) then raise exception 'Patrón ambiguo en %: %',signature,replacements[i];end if;
  d=replace(d,replacements[i],replacements[i+1]);
 end loop;
 execute d;
end $$;

insert into public.roles(id,nombre,sistema,descripcion,modulos,acciones)
select 'dueno_lectura','Dueño (solo lectura)',true,'Ve toda la información del negocio, como el Dueño, y puede preparar ventas y presupuestos. No cobra, no cambia configuración, precios, stock, usuarios ni ningún otro dato.',
 d.modulos,array['verMontos','verPrecios','verCostos','reporteGlobal','comprobantesTodos','alertasStock','descuentoManual','pedidoCrear']
from public.roles d where d.id='dueno';

create or replace function business_internal.is_read_only_owner() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.perfiles where id=(select auth.uid()) and activo and rol_id='dueno_lectura');
$$;
revoke all on function business_internal.is_read_only_owner() from public,anon;

-- Lectura: módulos y permisos que en el sistema también habilitan a ver (sueldos, cierres, usuarios, auditoría).
-- No habilitan a escribir: guard_read_only_owner corta toda operación que no sea una venta.
select pg_temp.patch_function('public.business_can(text)',array[
 $a$when p.rol_id='socio' then requested='module:reparto'$a$,
 $b$when p.rol_id='socio' then requested='module:reparto'
 when p.rol_id='dueno_lectura' then requested like 'module:%' or requested=any(array['cierreFinalCaja','sueldosGestionar','gestionarUsuarios']) or requested=any(r.acciones)$b$]);
select pg_temp.patch_function('business_internal.load_tables(jsonb)',array[
 $a$p_owner=exists(select 1 from public.perfiles where id=(select auth.uid()) and rol_id='dueno' and activo)$a$,
 $b$p_owner=exists(select 1 from public.perfiles where id=(select auth.uid()) and rol_id in('dueno','dueno_lectura') and activo)$b$]);
select pg_temp.patch_function('business_internal.row_in_scope(jsonb,jsonb)',array[
 $a$where id=auth.uid() and rol_id='dueno' and activo)$a$,$b$where id=auth.uid() and rol_id in('dueno','dueno_lectura') and activo)$b$]);
select pg_temp.patch_function('public.business_audit_read_allowed(text,jsonb,jsonb)',array[
 $a$and activo and rol_id='dueno')$a$,$b$and activo and rol_id in('dueno','dueno_lectura'))$b$]);
select pg_temp.patch_function('public.profit_sharing_load()',array[
 $a$if business_internal.is_owner() then$a$,$b$if business_internal.is_owner() or business_internal.is_read_only_owner() then$b$]);

-- Escritura: lista cerrada. Todo lo que no figura acá se rechaza, también las operaciones que se agreguen más adelante.
create or replace function business_internal.guard_read_only_owner(operation text,changes jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare t text;c jsonb;
begin
 if not business_internal.is_read_only_owner() then return;end if;
 if operation not in('data.edit','sale.prepare','sale.quote','sale.cancel','order.prepare') then
  raise exception 'Tu perfil es de solo lectura: podés preparar ventas, pero no hacer este cambio.' using errcode='42501';
 end if;
 if jsonb_typeof(changes) is distinct from 'object' then return;end if;
 for t,c in select key,value from jsonb_each(changes) loop
  if operation='data.edit' and t not in('clientes','obras','notificaciones') then
   raise exception 'Tu perfil es de solo lectura: podés preparar ventas, pero no hacer este cambio.' using errcode='42501';
  end if;
  if t not in('presupuesto_items','venta_items','pedido_venta_items') and jsonb_typeof(c->'delete')='array' and jsonb_array_length(c->'delete')>0 then
   raise exception 'Tu perfil es de solo lectura: no podés eliminar datos.' using errcode='42501';
  end if;
  if jsonb_typeof(c->'upsert') is distinct from 'array' then continue;end if;
  -- Un cliente o una obra nuevos hacen falta para vender; los que ya existen no se modifican.
  if t='clientes' and exists(select 1 from jsonb_array_elements(c->'upsert') r join public.clientes x on x.id=r->>'id')
   or t='obras' and exists(select 1 from jsonb_array_elements(c->'upsert') r join public.obras x on x.id=r->>'id') then
   raise exception 'Tu perfil es de solo lectura: podés agregar un cliente para una venta, pero no modificar los que ya están.' using errcode='42501';
  end if;
  -- Solo toca sus propias ventas.
  if t='ventas' and exists(select 1 from jsonb_array_elements(c->'upsert') r join public.ventas x on x.numero::text=r->>'numero' where x.vendedor_id is distinct from auth.uid())
   or t='pedidos_venta' and exists(select 1 from jsonb_array_elements(c->'upsert') r join public.pedidos_venta x on x.numero::text=r->>'numero' where x.vendedor_id is distinct from auth.uid()) then
   raise exception 'Tu perfil es de solo lectura: solo podés cambiar las ventas que preparaste vos.' using errcode='42501';
  end if;
 end loop;
end $$;
revoke all on function business_internal.guard_read_only_owner(text,jsonb) from public,anon,authenticated;
select pg_temp.patch_function('public.commit_business_operation(text,jsonb,bigint,uuid,jsonb)',array[
 $a$ perform business_internal.authorize_operation(operation);$a$,
 $b$ perform business_internal.authorize_operation(operation);
 perform business_internal.guard_read_only_owner(operation,changes);$b$]);

-- Ve datos que solo ve el Dueño (costos, reparto): solo el Dueño crea, cambia o archiva estas cuentas.
select pg_temp.patch_function('public.save_business_user(uuid,uuid,text,text,text,boolean,text[],boolean,numeric,numeric)',array[
 $a$(role_id in('dueno','admin_general') or target.rol_id in('dueno','admin_general'))$a$,
 $b$(role_id in('dueno','admin_general','dueno_lectura') or target.rol_id in('dueno','admin_general','dueno_lectura'))$b$]);
select pg_temp.patch_function('public.business_archive_user(uuid,text,boolean)',array[
 $a$(tgt.rol_id='admin_general' and actor.rol_id<>'dueno')$a$,$b$(tgt.rol_id in('admin_general','dueno_lectura') and actor.rol_id<>'dueno')$b$]);

-- Los permisos del rol son fijos: nadie los amplía ni lo elimina desde la aplicación.
create or replace function business_internal.protect_read_only_owner() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and (old.id='dueno_lectura' or (tg_op='UPDATE' and new.id='dueno_lectura')) then
  raise exception 'El rol «Dueño (solo lectura)» no se modifica.' using errcode='42501';
 end if;
 return case when tg_op='DELETE' then old else new end;
end $$;
revoke all on function business_internal.protect_read_only_owner() from public,anon,authenticated;
create trigger protect_read_only_owner before update or delete on public.roles for each row execute function business_internal.protect_read_only_owner();
