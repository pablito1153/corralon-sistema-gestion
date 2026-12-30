-- Arreglos encontrados al probar el sistema completo (QA 19/10/2026).
-- Cada reemplazo parte de la definición vigente de la función y falla si el patrón esperado no está (salvo que ya esté aplicado).
create or replace function pg_temp.patch_function(signature text,replacements text[]) returns void language plpgsql as $$
declare d text=pg_get_functiondef(signature::regprocedure);fixed text;i int;
begin
 for i in 1..array_length(replacements,1) by 2 loop
  if position(replacements[i+1] in d)>0 and position(replacements[i] in d)=0 then continue;end if;
  if position(replacements[i] in d)=0 then raise exception 'Patrón no encontrado en %: %',signature,replacements[i];end if;
  fixed=replace(d,replacements[i],replacements[i+1]);d=fixed;
 end loop;
 execute d;
end $$;

-- 1) Cancelar una venta o un presupuesto de pedido no debe volver a calcular precios de sus líneas.
select pg_temp.patch_function('business_internal.normalize_sales(jsonb)',array[
 $a$op in('sale.collect','sale.return')$a$,$b$op in('sale.collect','sale.return','sale.cancel')$b$,
 $a$if old_value is not null and old_value->>'etapa' not in('presupuesto','rechazado') then continue;end if;$a$,
 $b$if op='order.cancel' or (old_value is not null and old_value->>'etapa' not in('presupuesto','rechazado')) then continue;end if;$b$]);

-- 2) Devolución: el alias r chocaba con la variable r de la función.
select pg_temp.patch_function('business_internal.validate_stock_operation(text)',array[
 $a$changed_records('notas_credito') r$a$,$b$changed_records('notas_credito') cn$b$,
 $a$n.id=r.record_id and r.before_value is null$a$,$b$n.id=cn.record_id and cn.before_value is null$b$]);

-- 3) Ventas con combos: el alias p chocaba con la variable p (productos).
select pg_temp.patch_function('business_internal.canonical_line(jsonb,text,text)',array[
 $a$join public.productos p on p.codigo=x.codigo$a$,$b$join public.productos pr on pr.codigo=x.codigo$b$,
 $a$sum(x.cantidad*p.costo)$a$,$b$sum(x.cantidad*pr.costo)$b$]);

-- 4) Cheques (depositar, acreditar, rechazar) y alta de sucursales tienen su operación propia.
select pg_temp.patch_function('business_internal.operation_table_allowed(text,text)',array[
 $a$"delivery.edit":[$a$,$b$"cheque.manage":["cheques"],"branch.manage":["sucursales","cajas","stock_sucursal"],"delivery.edit":[$b$]);
select pg_temp.patch_function('business_internal.authorize_operation(text)',array[
 $a$ when 'delivery.edit' then$a$,$b$ when 'cheque.manage' then array['chequesGestionar'] when 'branch.manage' then array['gestionarSucursales'] when 'delivery.edit' then$b$]);
-- Un cheque solo cambia de estado: nunca su importe, librador ni fechas originales.
select pg_temp.patch_function('business_internal.guard_critical_record(text,text,jsonb,jsonb)',array[
 $a$ if model_table='notificaciones' and old_row is not null then$a$,
 $b$ if model_table='cheques' and op='cheque.manage' and (old_row is null or (v-array['estado','endosado_a','proveedor_id','historial','metadata']) is distinct from (o-array['estado','endosado_a','proveedor_id','historial','metadata'])) then raise exception 'Un cheque solo cambia de estado; su importe y datos originales no se modifican.' using errcode='42501';end if;
 if model_table='notificaciones' and old_row is not null then$b$]);
-- Al crear una sucursal se crean sus sesiones de caja cerradas.
select pg_temp.patch_function('business_internal.guard_cash_record(text,jsonb,jsonb)',array[
 $a$  if op='cash.open' then$a$,
 $b$  if op='branch.manage' and old_row is null and not coalesce((new_row->>'abierta')::boolean,false) then null;
  elsif op='cash.open' then$b$]);
revoke all on all functions in schema business_internal from public,anon,authenticated;
