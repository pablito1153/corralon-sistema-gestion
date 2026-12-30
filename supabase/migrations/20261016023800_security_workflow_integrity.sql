
create or replace function business_internal.guard_workflow_record(model_table text,old_row jsonb,new_row jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare op text=business_internal.current_operation();source_value jsonb;paid numeric;balance numeric;
begin
 if model_table='orden_compra_items' then
  if old_row is null and coalesce((new_row->>'cantidad_recibida')::numeric,0)<>0 then raise exception 'Una orden nueva comienza sin recepciones.' using errcode='42501';end if;
  if old_row is not null and new_row->'cantidad_recibida' is distinct from old_row->'cantidad_recibida' and op<>'purchase.receive' then raise exception 'Recibir mercadería exige su operación de recepción y stock.' using errcode='42501';end if;
  if old_row is not null and coalesce((old_row->>'cantidad_recibida')::numeric,0)>0 and (business_internal.record_value(old_row)-'cantidad_recibida') is distinct from (business_internal.record_value(new_row)-'cantidad_recibida') then raise exception 'La línea recibida conserva material, costo y cantidad originales.' using errcode='42501';end if;
  if not business_internal.finite_amount((new_row->>'cantidad_recibida')::numeric) or (new_row->>'cantidad_recibida')::numeric>(new_row->>'cantidad')::numeric then raise exception 'Recepción fuera de la cantidad comprada.' using errcode='22023';end if;
 elsif model_table='entrega_items' and old_row is not null and business_internal.record_value(new_row) is distinct from business_internal.record_value(old_row) then
  raise exception 'Los artículos despachados conservan la compra de origen.' using errcode='42501';
 elsif model_table='entregas' then
  if old_row is not null and (new_row->>'pedido_numero' is distinct from old_row->>'pedido_numero' or new_row->>'pedido_venta_numero' is distinct from old_row->>'pedido_venta_numero' or new_row->>'acopio_id' is distinct from old_row->>'acopio_id' or new_row->>'cliente_id' is distinct from old_row->>'cliente_id' or new_row->>'sucursal' is distinct from old_row->>'sucursal') then raise exception 'No se reasigna una entrega a otra venta, cliente o sucursal.' using errcode='42501';end if;
  if new_row->>'pedido_venta_numero' is not null then
   source_value=business_internal.operation_after('pedidos_venta',new_row->>'pedido_venta_numero');
   select coalesce(sum(monto),0) into paid from public.pedido_venta_pagos where pedido_numero=(new_row->>'pedido_venta_numero')::bigint;
   balance=greatest(0,(source_value->>'total')::numeric-paid);
  elsif new_row->>'pedido_numero' is not null then
   source_value=business_internal.operation_after('ventas',new_row->>'pedido_numero');
   select coalesce(sum(monto),0) into paid from public.venta_pagos where venta_numero=(new_row->>'pedido_numero')::bigint;
   balance=greatest(0,(source_value->>'total')::numeric-paid);
  elsif new_row->>'acopio_id' is not null then
   source_value=business_internal.operation_after('acopios',new_row->>'acopio_id');balance=0;
  end if;
  if source_value is null or source_value->>'cliente_id' is distinct from new_row->>'cliente_id' then raise exception 'La entrega exige una compra válida de su cliente.' using errcode='42501';end if;
  -- These are projections of receipts, never proof that money was collected.
  new_row=jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')||jsonb_build_object('cobrado',balance<=0,'aCobrar',case when coalesce((source_value->'entrega'->>'contrarrembolso')::boolean,false) then balance else 0 end));
 end if;
 return new_row;
end $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
