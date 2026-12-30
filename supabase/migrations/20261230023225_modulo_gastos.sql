-- 29/12/2026 · Módulo Gastos.
-- Los gastos de caja siguen en movimientos_manuales; los pagados desde las cuentas del Dueño, en socios_gastos (privada del Dueño).
-- Pagos a proveedores y fletes de compras que salen de la caja quedan vinculados a su documento y no cuentan como gasto.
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

-- 1) Cuentas del Dueño: rubro, sucursal, medio, comprobante y empleado del viático. Lo ya cargado queda en «Otros gastos».
alter table public.socios_gastos
 add column rubro text not null default 'Otros gastos' check(length(trim(rubro)) between 1 and 80),
 add column sucursal text references public.sucursales(id),
 add column medio text not null default '' check(medio in('','Transferencia','Efectivo','Débito o billetera','Cheque')),
 add column comprobante text not null default '' check(length(comprobante)<=40),
 add column empleado_id text references public.empleados(id);
create index socios_gastos_sucursal on public.socios_gastos(sucursal);
create index socios_gastos_empleado on public.socios_gastos(empleado_id) where empleado_id is not null;

select pg_temp.patch_function('public.profit_sharing_load()',array[
 $a$'detalle',g.detalle,'anulado',g.anulado)$a$,
 $b$'detalle',g.detalle,'anulado',g.anulado,'rubro',g.rubro,'sucursal',g.sucursal,'medio',g.medio,'comprobante',g.comprobante,'empleadoId',g.empleado_id,'usuario',(select nombre from public.perfiles where id=g.created_by))$b$]);
select pg_temp.patch_function('public.profit_sharing_save(text,jsonb)',array[
 $a$  insert into public.socios_gastos(id,fecha,monto,detalle) values(k,(payload->>'fecha')::date,round((payload->>'monto')::numeric,2),trim(payload->>'detalle')) on conflict(id) do nothing;$a$,
 $b$  if trim(coalesce(payload->>'rubro','')) in('Sueldos','Retiro del dueño','Pago a proveedor','Flete de compra') then raise exception 'Eso no se carga como gasto: tiene su propia pantalla.' using errcode='22023';end if;
  insert into public.socios_gastos(id,fecha,monto,detalle,rubro,sucursal,medio,comprobante,empleado_id)
   values(k,(payload->>'fecha')::date,round((payload->>'monto')::numeric,2),trim(payload->>'detalle'),coalesce(nullif(trim(payload->>'rubro'),''),'Otros gastos'),nullif(payload->>'sucursal',''),coalesce(payload->>'medio',''),trim(coalesce(payload->>'comprobante','')),nullif(payload->>'empleadoId','')) on conflict(id) do nothing;$b$]);

-- 2) Revertir un gasto de caja con rubro. Hasta ahora se rechazaba todo asiento con rubro, y desde el 18/12 todos lo llevan.
select pg_temp.patch_function('business_internal.validate_cash_operation(text,jsonb)',array[
 $a$coalesce(source_value->>'categoria','')<>''$a$,$b$coalesce(source_value->>'categoria','') in('Sueldos','Pago a proveedor')$b$]);

-- 3) Anular un pago a proveedor devuelve a la caja lo que salió de ella.
select pg_temp.patch_function('business_internal.operation_table_allowed(text,text)',array[
 $a$"provider.void_payment":["movimientos_proveedor","cheques"]$a$,$b$"provider.void_payment":["movimientos_proveedor","cheques","movimientos_manuales","caja_movimientos"]$b$]);
select pg_temp.patch_function('business_internal.validate_void_operations(text,jsonb)',array[
 $a$  cheque_id=pay->>'cheque_id';$a$,
 $b$  source_id=pay->'metadata'->>'cajaManualId';
  if exists(select 1 from business_internal.changed_records('movimientos_manuales') where before_value is not null) then raise exception 'La anulación no modifica asientos de caja existentes.' using errcode='42501';end if;
  select count(*) into new_manuals from business_internal.changed_records('movimientos_manuales') where before_value is null;
  if source_id is null then
   if new_manuals<>0 then raise exception 'Este pago no salió de una caja: no admite contra-asiento.' using errcode='42501';end if;
  else
   select to_jsonb(x) into m from public.movimientos_manuales x where x.id=source_id;
   if m is null or new_manuals<>1 then raise exception 'La anulación debe devolver el importe a la caja de la que salió.' using errcode='42501';end if;
   select c.after_value into v from business_internal.changed_records('movimientos_manuales') c where c.before_value is null;
   if v->>'tipo'<>'ingreso' or (v->>'monto')::numeric<>(m->>'monto')::numeric or v->>'sucursal' is distinct from m->>'sucursal' or v->>'caja' is distinct from m->>'caja' or v->'metadata'->>'reversoDe' is distinct from source_id then
    raise exception 'El contra-asiento debe compensar exactamente el pago en la misma caja.' using errcode='42501';end if;
  end if;
  cheque_id=pay->>'cheque_id';$b$]);
select pg_temp.patch_function('business_internal.stamp_void()',array[
 $a$ elsif tg_table_name='movimientos_proveedor' and op='provider.void_payment'$a$,
 $b$ elsif tg_table_name='movimientos_manuales' and op='provider.void_payment' and tg_op='INSERT' then
  new.metadata=coalesce(new.metadata,'{}')||jsonb_build_object('motivoReverso',reason,'reversadoPorId',auth.uid(),'reversadoEn',clock_timestamp());
 elsif tg_table_name='movimientos_proveedor' and op='provider.void_payment'$b$]);

-- 4) «Pago a proveedor» y «Flete de compra» no restan de la ganancia: solo se aceptan atados a su documento.
create or replace function business_internal.validate_expense_links(operation text) returns void
language plpgsql stable security definer set search_path='' as $$
declare r record;v jsonb;pay jsonb;oc public.ordenes_compra;
begin
 for r in select * from business_internal.changed_records('movimientos_manuales') where before_value is null loop
  v=r.after_value;
  if v->>'categoria'='Pago a proveedor' then
   if v->'metadata' ? 'reversoDe' then
    if operation<>'provider.void_payment' then raise exception 'El pago a un proveedor se anula desde el proveedor.' using errcode='42501';end if;
    continue;
   end if;
   select c.after_value into pay from business_internal.changed_records('movimientos_proveedor') c where c.before_value is null and c.record_id=v->'metadata'->>'pagoProveedorId';
   if operation<>'provider.pay' or pay is null or pay->>'tipo'<>'pago' or pay->>'medio'<>'Efectivo' or v->>'tipo'<>'egreso' or coalesce(v->>'caja','') not in('pos','pedidos')
    or (pay->>'total')::numeric is distinct from (v->>'monto')::numeric or pay->'metadata'->>'sucursal' is distinct from v->>'sucursal' or pay->'metadata'->>'cajaManualId' is distinct from r.record_id then
    raise exception 'La salida de caja debe coincidir con el pago al proveedor.' using errcode='42501';end if;
  elsif v->>'categoria'='Flete de compra' then
   select * into oc from public.ordenes_compra where id=v->'metadata'->>'ocId';
   if operation<>'cash.entry' or v->>'tipo'<>'egreso' or oc.id is null or oc.estado='cancelada' or oc.sucursal is distinct from v->>'sucursal' then raise exception 'El flete se paga desde su compra.' using errcode='42501';end if;
   if exists(select 1 from public.movimientos_manuales x where x.id<>r.record_id and x.categoria='Flete de compra' and x.metadata->>'ocId'=oc.id
     and not exists(select 1 from public.movimientos_manuales z where z.metadata->>'reversoDe'=x.id)) then raise exception 'El flete de esa compra ya está pagado.' using errcode='23505';end if;
  end if;
 end loop;
 for r in select * from business_internal.changed_records('movimientos_proveedor') where before_value is null and after_value->>'tipo'='pago' and after_value->'metadata' ? 'cajaManualId' loop
  if not exists(select 1 from business_internal.changed_records('movimientos_manuales') c where c.before_value is null and c.record_id=r.after_value->'metadata'->>'cajaManualId' and c.after_value->>'categoria'='Pago a proveedor') then
   raise exception 'El pago en efectivo debe descontarse de su caja.' using errcode='42501';end if;
 end loop;
end $$;
select pg_temp.patch_function('business_internal.validate_business_operation(text,jsonb,jsonb)',array[
 $a$ perform business_internal.validate_void_operations(operation,operation_context);$a$,
 $b$ perform business_internal.validate_void_operations(operation,operation_context);
 perform business_internal.validate_expense_links(operation);$b$]);
revoke all on all functions in schema business_internal from public,anon,authenticated;
