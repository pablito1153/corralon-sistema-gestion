create or replace function business_internal.validate_sale_operations(operation text) returns void
language plpgsql security definer set search_path='' as $$
declare r record;s jsonb;o jsonb;paid numeric;new_paid numeric;linked numeric;n record;expected_total numeric;returned numeric;original public.venta_items;factor numeric;line jsonb;original_qty numeric;change_amount numeric;
begin
 for r in select * from business_internal.changed_records('ventas') loop
  s=r.after_value;o=r.before_value;
  if s is null then raise exception 'Las ventas no se eliminan.' using errcode='42501';end if;
  if o is null and s->>'estado'<>'esperando_cobro' then raise exception 'Primero se prepara la venta; el cobro es una operación separada.' using errcode='42501';end if;
  if o is not null and operation='sale.collect' and
   (business_internal.record_value(s)-array['estado','fecha_cobro','medio_pago','cobrado_por','vuelto','modalidad','metadata']) is distinct from
   (business_internal.record_value(o)-array['estado','fecha_cobro','medio_pago','cobrado_por','vuelto','modalidad','metadata']) then
   raise exception 'Cobrar no permite cambiar el ticket original.' using errcode='42501';
  end if;
  if operation='sale.cancel' then
   if o is null or o->>'estado'<>'esperando_cobro' or s->>'estado'<>'cancelado' or exists(select 1 from public.venta_pagos where venta_numero=r.record_id::bigint) then raise exception 'Una venta con cobros se corrige mediante devolución autorizada.' using errcode='42501';end if;
   if not public.business_can('cajaPos') and o->>'vendedor_id' is distinct from auth.uid()::text then raise exception 'Solo podés cancelar tus tickets pendientes.' using errcode='42501';end if;
  elsif s->>'estado' is distinct from o->>'estado' and o is not null and operation not in('sale.collect') then raise exception 'Transición de venta no autorizada.' using errcode='42501';
  end if;
  if operation='sale.collect' then
   if exists(select 1 from business_internal.changed_records('venta_items') i where coalesce(i.after_value->>'venta_numero',i.before_value->>'venta_numero')=r.record_id and business_internal.record_value(i.before_value) is distinct from business_internal.record_value(i.after_value)) then raise exception 'Cobrar conserva todas las líneas originales del ticket.' using errcode='42501';end if;
   if o->>'estado' not in('esperando_cobro','pendiente_pago','pagado') then raise exception 'La venta no admite cobros.' using errcode='22023';end if;
   select coalesce(sum(monto),0) into paid from public.venta_pagos where venta_numero=r.record_id::bigint;
   if paid>(s->>'total')::numeric+0.01 then raise exception 'Los pagos superan el total de la venta.' using errcode='22023';end if;
   if s->>'modalidad'<>'acopio' and s->>'estado' is distinct from (case when round(paid,2)<round((s->>'total')::numeric,2) then 'pendiente_pago' else 'pagado' end) then raise exception 'El estado no coincide con los pagos registrados.' using errcode='22023';end if;
   select coalesce(sum((x.after_value->>'monto')::numeric),0) into new_paid from business_internal.changed_records('venta_pagos') x where x.before_value is null and (x.after_value->>'venta_numero')::bigint=r.record_id::bigint and x.after_value->>'medio'<>'Nota de crédito';
   select coalesce(sum((x.after_value->>'monto')::numeric),0) into linked from business_internal.changed_records('movimientos_caja') x
     where x.before_value is null and x.after_value->>'tipo'='venta' and (x.after_value->>'pedido_numero')::bigint=r.record_id::bigint and x.after_value->>'medio_pago'<>'Nota de crédito';
   if abs(new_paid-linked)>0.01 then raise exception 'El cobro y sus recibos deben registrarse juntos.' using errcode='22023';end if;
   if o->>'estado'='pagado' and new_paid>0 then raise exception 'La venta ya estaba cobrada.' using errcode='22023';end if;
  end if;
 end loop;

 for r in select * from business_internal.changed_records('pedidos_venta') loop
  s=r.after_value;o=r.before_value;
  if s is null then raise exception 'Los pedidos no se eliminan.' using errcode='42501';end if;
  if o is null and s->>'etapa' not in('presupuesto','solicitado','recibido') then raise exception 'Estado inicial de pedido inválido.';end if;
  if o is null and s->>'etapa' in('solicitado','recibido') and operation<>'order.confirm' then raise exception 'Confirmar requiere una operación explícita.' using errcode='42501';end if;
  if o is not null and s->>'etapa' is distinct from o->>'etapa' then
   if not((operation='order.confirm' and o->>'etapa' in('presupuesto','rechazado') and s->>'etapa' in('solicitado','recibido')) or
    (operation='order.prepare' and o->>'etapa'='presupuesto' and s->>'etapa'='rechazado') or
    (operation in('order.progress','purchase.receive','delivery.edit') and o->>'etapa'='solicitado' and s->>'etapa'='recibido') or
    (operation in('order.progress','order.acopio','delivery.edit') and o->>'etapa'='recibido' and s->>'etapa'='entregado') or
    (operation='delivery.edit' and o->>'etapa'='entregado' and s->>'etapa'='recibido') or
    (operation='order.cancel' and o->>'etapa' in('presupuesto','solicitado','recibido') and s->>'etapa'='cancelado')) then raise exception 'Transición de pedido no autorizada.' using errcode='42501';end if;
  end if;
  if s->>'etapa'='recibido' and exists(select 1 from public.ordenes_compra oc join public.orden_compra_items i on i.orden_compra_id=oc.id where oc.id in(select jsonb_array_elements_text(coalesce(s->'encargo'->'ocIds','[]'))) and i.cantidad_recibida<i.cantidad) then raise exception 'Falta recibir mercadería del proveedor.' using errcode='22023';end if;
  select coalesce(sum(monto),0) into paid from public.pedido_venta_pagos where pedido_numero=r.record_id::bigint;
  if operation='order.confirm' and public.business_can('pedidoCobrar') and paid<=0 then raise exception 'Confirmar un pedido exige una entrega de dinero.' using errcode='22023';end if;
  if operation='order.confirm' and o is not null and (business_internal.record_value(s)-array['etapa','fecha_confirmacion','fecha_recibido','fecha_vencimiento','fecha_llegada_estimada','entrega','encargo','historial','metadata']) is distinct from (business_internal.record_value(o)-array['etapa','fecha_confirmacion','fecha_recibido','fecha_vencimiento','fecha_llegada_estimada','entrega','encargo','historial','metadata']) then raise exception 'Confirmar conserva el presupuesto autorizado.' using errcode='42501';end if;
  if paid>(s->>'total')::numeric+0.01 then raise exception 'Los pagos superan el total del pedido.' using errcode='22023';end if;
  if operation='order.confirm' and paid<=0 and exists(select 1 from public.auditoria where solicitud_id=business_internal.current_request() and tabla not in('pedidos_venta','pedido_venta_items','notificaciones')) then raise exception 'Sin seña solo se deriva la solicitud a Caja; no se compra, reserva ni despacha.' using errcode='42501';end if;
  if operation='order.cancel' and paid>0 then
   if not public.business_can('devolucion') then raise exception 'Reintegrar un pedido cobrado requiere permiso de devolución.' using errcode='42501';end if;
   select coalesce(sum((x.after_value->>'monto')::numeric),0) into linked from business_internal.changed_records('movimientos_manuales') x
    where x.before_value is null and x.after_value->>'tipo'='egreso' and x.after_value->>'descripcion'='Reintegro por cancelación PV-'||r.record_id;
   if abs(linked-paid)>0.01 then raise exception 'La cancelación debe registrar el reintegro exacto.' using errcode='22023';end if;
  end if;
 end loop;

 for r in select * from business_internal.changed_records('notas_credito') loop
  if r.before_value is not null then continue;end if;
  select to_jsonb(v) into s from public.ventas v where numero=(r.after_value->>'pedido_numero')::bigint;
  if s is null or s->>'estado' not in('pagado','pendiente_pago') or s->>'cliente_id' is distinct from r.after_value->>'cliente_id' or s->>'sucursal' is distinct from r.after_value->>'sucursal' then raise exception 'La devolución no corresponde a una venta cobrada.' using errcode='22023';end if;
  factor=case when (s->>'subtotal')::numeric>0 then ((s->>'subtotal')::numeric-coalesce((s->>'descuento')::numeric,0))/(s->>'subtotal')::numeric else 1 end;
  expected_total=0;
  for line in select to_jsonb(i) from public.nota_credito_items i where notas_credit_id=r.record_id loop
   select * into original from public.venta_items where venta_numero=(s->>'numero')::bigint and orden=(line->'metadata'->>'idx')::integer;
   if original.id is null or original.codigo is distinct from line->>'codigo' or (line->>'cantidad')::numeric<=0 then raise exception 'Artículo de devolución inválido.' using errcode='22023';end if;
   select coalesce(sum(i.cantidad),0) into returned from public.nota_credito_items i join public.notas_credito h on h.id=i.notas_credit_id where h.pedido_numero=(s->>'numero')::bigint and coalesce((i.metadata->>'idx')::integer,-1)=original.orden;
   if returned>original.cantidad then raise exception 'No se puede devolver más de lo vendido.' using errcode='22023';end if;
   if (line->>'precio')::numeric<>round(original.precio*factor) or coalesce((line->'metadata'->>'importe')::numeric,0)<>round(original.precio*factor*(line->>'cantidad')::numeric) then raise exception 'El reintegro debe usar el importe histórico cobrado.' using errcode='42501';end if;
   expected_total=expected_total+round(original.precio*factor*(line->>'cantidad')::numeric);
  end loop;
  if expected_total<=0 or expected_total<>(r.after_value->>'total')::numeric then raise exception 'Total de nota de crédito inválido.' using errcode='22023';end if;
 end loop;
end $$;

create or replace function business_internal.validate_security_amounts() returns void
language plpgsql stable security definer set search_path='' as $$
declare entry record;r record;field text;value numeric;
begin
 for entry in select distinct tabla from public.auditoria where solicitud_id=business_internal.current_request() loop
  for r in select * from business_internal.changed_records(entry.tabla) loop
   if r.after_value is null then continue;end if;
   foreach field in array array['monto','precio','costo','neto','iva','total','subtotal','contado','recontado','monto_inicial','fondo_siguiente'] loop
    if r.after_value?field and r.after_value->field<>'null'::jsonb then
     value=(r.after_value->>field)::numeric;
     if not business_internal.finite_amount(value) then raise exception 'Importe inválido en %.%.',entry.tabla,field using errcode='22023';end if;
    end if;
   end loop;
   if entry.tabla='movimientos_stock' and (not business_internal.finite_amount((r.after_value->>'cantidad')::numeric,true) or ((r.after_value->>'cantidad')::numeric<=0 and r.after_value->>'tipo'<>'ajuste')) then raise exception 'Cantidad de stock inválida.' using errcode='22023';end if;
  end loop;
 end loop;
end $$;

create or replace function business_internal.validate_business_operation(operation text,changes jsonb,operation_context jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare m record;r record;
begin
 perform business_internal.validate_security_amounts();
 -- Recheck final parent scope after all deferred parents have been created.
 for m in select table_name,definition from business_internal.models where changes?table_name loop
  for r in select * from business_internal.changed_records(m.table_name) loop
   if r.before_value is not null and not business_internal.row_in_scope(m.definition,r.before_value) then raise exception 'Registro original fuera de tu alcance.' using errcode='42501';end if;
   if r.after_value is not null and not business_internal.row_in_scope(m.definition,r.after_value) then raise exception 'Registro final fuera de tu alcance.' using errcode='42501';end if;
  end loop;
 end loop;
 perform business_internal.validate_sale_operations(operation);
 perform business_internal.validate_payment_links(operation);
 perform business_internal.validate_stock_operation(operation);
 perform business_internal.validate_cash_operation(operation,operation_context);
 perform business_internal.validate_attendance_operation(operation,operation_context);
 perform business_internal.validate_transport_settlement(operation);
 perform business_internal.validate_provider_operations(operation);
end $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
