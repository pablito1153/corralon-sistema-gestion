-- 30/12/2026 · Decisión del negocio: al cancelar un pedido por encargo no se devuelve nada de lo pagado, ni la seña ni el total.
-- Única excepción: el corralón no consigue el producto (metadata.cancelacion.motivo='no_conseguido'). Ahí vuelve todo, cada pago por donde entró,
-- y lo registra el Dueño o el Administrador general con lo que pasó, mientras el pedido no esté recibido.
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

create or replace function business_internal.order_refunded(order_number bigint) returns boolean language sql stable security definer set search_path to '' as $$
 select exists(select 1 from public.pedidos_venta v where v.numero=order_number and v.etapa='cancelado' and v.metadata->'cancelacion'->>'motivo'='no_conseguido') $$;
-- Lo cobrado a cuenta corriente (o que rebotó) solo se descuenta cuando corresponde devolver.
create or replace function business_internal.order_cancel_credit(order_number bigint) returns numeric language sql stable security definer set search_path to '' as $$
 select coalesce(sum(p.monto),0) from public.pedido_venta_pagos p where p.pedido_numero=order_number and business_internal.order_refunded(order_number) and
  (p.medio in('Cuenta corriente','Saldo a favor') or p.acreditacion='rechazada' or exists(select 1 from public.cheques c where c.id=p.metadata->>'chequeId' and c.estado='rechazado')) $$;

-- El motivo se escribe al cancelar y después no cambia.
select pg_temp.patch_function('business_internal.guard_critical_record(text,text,jsonb,jsonb)',array[
 $a$  if (coalesce(new_row->'metadata','{}')-array['saldoDevuelto','historial','encargo','entregaId','acopioId','cobroDomicilio','fechaDespacho','notificacionProveedor','ocIds']) is distinct from
     (coalesce(old_row->'metadata','{}')-array['saldoDevuelto',$a$,
 $b$  if (coalesce(new_row->'metadata','{}')-array['saldoDevuelto','historial','encargo','entregaId','acopioId','cobroDomicilio','fechaDespacho','notificacionProveedor','ocIds',case when op='order.cancel' then 'cancelacion' else 'ocIds' end]) is distinct from
     (coalesce(old_row->'metadata','{}')-array['saldoDevuelto',$b$]);

select pg_temp.patch_function('business_internal.validate_sale_operations(text)',array[
 $a$  if operation='order.cancel' and paid>0 then
$a$,
 $b$  if operation='order.cancel' and coalesce(jsonb_typeof(s->'metadata'->'cancelacion'),'null')<>'null' then
   if not business_internal.order_refunded(r.record_id::bigint) or paid<=0 or length(btrim(coalesce(s->'metadata'->'cancelacion'->>'detalle','')))<3 then raise exception 'Para devolver lo pagado hay que escribir qué pasó con el producto.' using errcode='22023';end if;
   if o->>'etapa'<>'solicitado' then raise exception 'El producto ya llegó: lo pagado no se devuelve.' using errcode='22023';end if;
   if not exists(select 1 from public.perfiles p where p.id=(select auth.uid()) and p.activo and p.rol_id in('dueno','admin_general')) then raise exception 'Devolver lo pagado porque no se consiguió el producto corresponde al Dueño o al Administrador general.' using errcode='42501';end if;
  end if;
  if operation='order.cancel' and paid>0 and not business_internal.order_refunded(r.record_id::bigint) then
   if not public.business_can('devolucion') then raise exception 'El pedido ya tiene pagos: lo cancela Administración.' using errcode='42501';end if;
   if exists(select 1 from public.pedido_venta_pagos p where p.pedido_numero=r.record_id::bigint and p.acreditacion='pendiente') then raise exception 'El pedido tiene una transferencia sin verificar: confirmala o rechazala antes de cancelar.' using errcode='22023';end if;
  elsif operation='order.cancel' and paid>0 then
$b$,
 $a$ if operation='order.cancel' then
  for r in select * from business_internal.changed_records('cheques') loop$a$,
 $b$ if operation='order.cancel' then
  if exists(select 1 from business_internal.changed_records('movimientos_manuales') union all select 1 from business_internal.changed_records('caja_movimientos') union all select 1 from business_internal.changed_records('cheques') union all select 1 from business_internal.changed_records('cuenta_corriente_movimientos'))
   and not exists(select 1 from business_internal.changed_records('pedidos_venta') v where business_internal.order_refunded(v.record_id::bigint)) then
   raise exception 'Al cancelar un pedido, lo pagado no se devuelve. Recargá la página y volvé a intentar.' using errcode='42501';end if;
  for r in select * from business_internal.changed_records('cheques') loop$b$,
 $a$v on v.record_id=p.pedido_numero::text where p.metadata->>'chequeId'=r.record_id)$a$,
 $b$v on v.record_id=p.pedido_numero::text where p.metadata->>'chequeId'=r.record_id and business_internal.order_refunded(p.pedido_numero))$b$]);

revoke all on function business_internal.order_refunded(bigint) from public,anon,authenticated;
