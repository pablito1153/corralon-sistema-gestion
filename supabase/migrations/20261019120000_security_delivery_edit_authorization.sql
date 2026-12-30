-- delivery.edit lo envía el cliente al cambiar entregas y repartos, pero authorize_operation no lo listaba
-- y rechazaba la operación para cualquier rol. Se autoriza con los permisos de entrega ya existentes.
create or replace function business_internal.authorize_operation(operation text) returns void
language plpgsql stable security definer set search_path='' as $$
declare permissions text[];
begin
 perform public.get_business_identity();
 permissions=case operation
 when 'data.edit' then array[]::text[]
 when 'product.rename' then array['articulosGestionar']
 when 'sale.prepare' then array['module:pos','cajaPos']
 when 'sale.quote' then array['module:pos','pedidoCrear']
 when 'sale.collect' then array['cajaPos']
 when 'sale.cancel' then array['module:pos','cajaPos']
 when 'sale.return' then array['devolucion']
 when 'order.prepare' then array['pedidoCrear','pedidoGestionar']
 when 'order.confirm' then array['pedidoGestionar','pedidoCobrar']
 when 'order.collect' then array['pedidoCobrar','cajaPedidos']
 when 'order.cancel' then array['pedidoGestionar']
 when 'order.progress' then array['pedidoGestionar','compras','entregaEstado','hojaReparto']
 when 'delivery.edit' then array['pedidoGestionar','entregaEstado','hojaReparto']
 when 'order.acopio' then array['pedidoGestionar','acopioRetiro']
 when 'acopio.collect' then array['cajaPos','ctaCtePago','pedidoCobrar']
 when 'acopio.retire' then array['acopioRetiro']
 when 'stock.adjust' then array['inventarioMov']
 when 'stock.transfer' then array['transferirStock']
 when 'stock.exchange' then array['intercambioSolicitar','intercambioGestionar']
 when 'purchase.edit' then array['compras']
 when 'purchase.receive' then array['compras']
 when 'provider.record' then array['compras','proveedoresPagos']
 when 'provider.pay' then array['proveedoresPagos']
 when 'account.collect' then array['ctaCtePago']
 when 'account.compensate' then array['ctaCteCompensar']
 when 'cash.open' then array['cajaPos','cajaPedidos']
 when 'cash.entry' then array['cajaPos','cajaPedidos']
 when 'cash.close' then array['cajaPos','cajaPedidos']
 when 'cash.approve' then array['cierreFinalCaja']
 when 'cash.reverse' then array['cajaPos','cajaPedidos']
 when 'transfer.verify' then array['verificarTransferencias']
 when 'attendance.clock' then array['asistenciaRegistrar']
 when 'attendance.correct' then array['asistenciaCorregir']
 when 'employee.manage' then array['empleadosGestionar','sueldosGestionar']
 when 'payroll.advance' then array['adelantosGestionar','sueldosGestionar']
 when 'payroll.pay' then array['sueldosGestionar']
 when 'transport.edit' then array['transporteGestionar']
 when 'transport.settle' then array['transportePagar']
 else null end;
 if permissions is null or (cardinality(permissions)>0 and not exists(select 1 from unnest(permissions) p where public.business_can(p))) then
  raise exception 'Tu rol no permite la operación %.',operation using errcode='42501';
 end if;
end $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
