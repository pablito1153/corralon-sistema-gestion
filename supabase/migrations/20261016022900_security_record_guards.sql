-- Record-level restrictions apply to every route, including indirect RPC calls.
create or replace function business_internal.rename_product_record(model_table text,value jsonb,old_code text,new_code text) returns jsonb
language plpgsql immutable set search_path='' as $$
declare result jsonb=business_internal.rename_product_json(value,old_code,new_code);
begin
 if model_table='productos' and result->>'codigo'=old_code then result=jsonb_set(result,'{codigo}',to_jsonb(new_code));end if;
 if model_table='stock_sucursal' then result=jsonb_set(result,'{id}',to_jsonb('['||to_jsonb(new_code)::text||','||to_jsonb(result->>'sucursal')::text||']'));end if;
 if model_table='producto_proveedores' then result=jsonb_set(result,'{id}',to_jsonb('['||to_jsonb(new_code)::text||','||(result->>'orden')||']'));end if;
 return result;
end $$;

create or replace function business_internal.valid_product_rename(model_table text,old_row jsonb,new_row jsonb,old_code text,new_code text) returns boolean
language plpgsql immutable set search_path='' as $$
declare expected_value jsonb=business_internal.rename_product_record(model_table,old_row,old_code,new_code);k text;
begin
 -- The established routine renames physical references and JSON snapshots in separate statements.
 -- Each changed field must equal its exact mechanical rewrite; all other fields remain intact.
 for k in select jsonb_object_keys(business_internal.record_value(new_row)) loop
  if business_internal.record_value(old_row)->k is distinct from business_internal.record_value(new_row)->k and
     business_internal.record_value(expected_value)->k is distinct from business_internal.record_value(new_row)->k then return false;end if;
 end loop;
 return true;
end $$;

create or replace function business_internal.guard_critical_record(model_table text,verb text,old_row jsonb,new_row jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare op text=business_internal.current_operation();v jsonb=business_internal.record_value(new_row);o jsonb=business_internal.record_value(old_row);parent jsonb;actor text;allowed_fields text[];role_actions text[];role_modules text[];
begin
 if model_table in('cajas','cierres_caja') then new_row=business_internal.guard_cash_record(model_table,old_row,new_row);v=business_internal.record_value(new_row);end if;
 if model_table in('fletes','trabajos_transporte','viajes_proveedor','adelantos_chofer') then new_row=business_internal.guard_transport_record(model_table,old_row,new_row);v=business_internal.record_value(new_row);end if;
 if model_table in('orden_compra_items','entrega_items','entregas') then new_row=business_internal.guard_workflow_record(model_table,old_row,new_row);v=business_internal.record_value(new_row);end if;
 select nombre into actor from public.perfiles where id=auth.uid() and activo;
 if actor is null then raise exception 'Cuenta no habilitada.' using errcode='42501';end if;
 if model_table in('movimientos_caja','movimientos_manuales','cuenta_corriente_movimientos','movimientos_proveedor','movimientos_stock','venta_pagos','pedido_venta_pagos','acopio_pagos','notas_credito','nota_credito_items','pagos_chofer','liquidaciones_sueldo','movimientos_transporte') and old_row is not null then
  if verb='DELETE' then raise exception 'El registro contabilizado no se elimina; usá su reverso.' using errcode='42501';end if;
  if model_table='movimientos_caja' and op='transfer.verify' then
   allowed_fields=array['acreditacion','referencia','metadata'];
   if (v-allowed_fields) is distinct from (o-allowed_fields) or
    (coalesce(v->'metadata','{}')-array['verificadoPor','verificadoPorId','fechaVerificacion','horaVerificacion','verificadoEn']) is distinct from
    (coalesce(o->'metadata','{}')-array['verificadoPor','verificadoPorId','fechaVerificacion','horaVerificacion','verificadoEn']) then raise exception 'Verificar no permite cambiar el cobro original.' using errcode='42501';end if;
   if old_row->>'acreditacion'<>'pendiente' or new_row->>'acreditacion' not in('acreditada','rechazada') then raise exception 'La transferencia ya fue resuelta o el estado es inválido.' using errcode='22023';end if;
   new_row=jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')||jsonb_build_object('verificadoPor',actor,'verificadoPorId',auth.uid(),'verificadoEn',clock_timestamp(),'fechaVerificacion',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','DD/MM/YYYY'),'horaVerificacion',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','HH24:MI')));
   return new_row;
  elsif model_table in('venta_pagos','pedido_venta_pagos','acopio_pagos') and op='transfer.verify' then
   if (v-array['metadata','acreditacion','referencia']) is distinct from (o-array['metadata','acreditacion','referencia']) or
      (coalesce(v->'metadata','{}')-array['acreditacion','referencia','verificadoPor','verificadoPorId','fechaVerificacion','horaVerificacion','verificadoEn']) is distinct from
      (coalesce(o->'metadata','{}')-array['acreditacion','referencia','verificadoPor','verificadoPorId','fechaVerificacion','horaVerificacion','verificadoEn']) then raise exception 'El importe y el medio originales no cambian al acreditar.' using errcode='42501';end if;
   new_row=jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')||jsonb_build_object('verificadoPor',actor,'verificadoPorId',auth.uid(),'verificadoEn',clock_timestamp(),'fechaVerificacion',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','DD/MM/YYYY'),'horaVerificacion',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','HH24:MI')));
   return new_row;
  elsif model_table='movimientos_proveedor' and coalesce((old_row->>'provisoria')::boolean,false) and old_row->>'tipo'='factura' and op in('provider.record','purchase.receive','purchase.edit') then
   if (v-array['neto','iva','total','fecha','comprobante','detalle','vencimiento','provisoria','metadata']) is distinct from (o-array['neto','iva','total','fecha','comprobante','detalle','vencimiento','provisoria','metadata']) then raise exception 'No se puede reasignar una factura provisoria.' using errcode='42501';end if;
   return new_row;
  elsif v is distinct from o then raise exception 'El registro contabilizado es inmutable; registrá una corrección compensatoria.' using errcode='42501';
  else return new_row;end if;
 end if;


 if model_table='venta_items' and op='sale.collect' and old_row is not null and v is distinct from o then raise exception 'Cobrar conserva los artículos y precios originales.' using errcode='42501';end if;
 if model_table='ventas' and old_row is not null and op='sale.prepare' and not public.business_can('cajaPos') and old_row->>'vendedor_id' is distinct from auth.uid()::text then raise exception 'Solo podés preparar tus propios tickets.' using errcode='42501';end if;

 if model_table='pedidos_venta' and new_row->>'etapa'='presupuesto' then
  if old_row is null or (coalesce((old_row->'metadata'->'validezPrecio'->>'venceEn')::timestamptz,(((old_row->>'fecha')::date+coalesce(nullif(old_row->'metadata'->>'hora',''),'00:00')::time) at time zone 'America/Argentina/Buenos_Aires')+interval '24 hours')<=clock_timestamp() and new_row->'metadata'->'validezPrecio' is distinct from old_row->'metadata'->'validezPrecio') then
   new_row=new_row||jsonb_build_object('fecha',(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date,'fecha_vencimiento',((clock_timestamp()+interval '24 hours') at time zone 'America/Argentina/Buenos_Aires')::date);
   new_row=jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')||jsonb_build_object('hora',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','HH24:MI'),'validezPrecio',jsonb_build_object('emitidoEn',clock_timestamp(),'venceEn',clock_timestamp()+interval '24 hours')));
  elsif old_row is not null and (new_row->>'fecha' is distinct from old_row->>'fecha' or new_row->>'fecha_vencimiento' is distinct from old_row->>'fecha_vencimiento' or new_row->'metadata'->'validezPrecio' is distinct from old_row->'metadata'->'validezPrecio') then raise exception 'Editar no renueva la vigencia del presupuesto.' using errcode='42501';end if;
  v=business_internal.record_value(new_row);
 end if;

 if model_table='presupuestos' and old_row is not null then
  if new_row->>'fecha' is distinct from old_row->>'fecha' or new_row->>'fecha_vencimiento' is distinct from old_row->>'fecha_vencimiento' or new_row->'metadata'->'validezPrecio' is distinct from old_row->'metadata'->'validezPrecio' then raise exception 'Editar no renueva la vigencia del presupuesto.' using errcode='42501';end if;
  if old_row->>'estado'='convertido' and v is distinct from o then raise exception 'El presupuesto convertido se conserva.' using errcode='42501';end if;
  if op='sale.prepare' and (v-array['estado','pedido_numero']) is distinct from (o-array['estado','pedido_numero']) then raise exception 'Convertir conserva el presupuesto original.' using errcode='42501';end if;
 end if;
 if model_table='pedidos_venta' and old_row is not null and op='order.collect' then
  if (v-array['historial','metadata','encargo']) is distinct from (o-array['historial','metadata','encargo']) or
   (coalesce(v->'metadata','{}')-'cobroDomicilio') is distinct from (coalesce(o->'metadata','{}')-'cobroDomicilio') or
   (new_row->'encargo' is distinct from old_row->'encargo' and coalesce(jsonb_array_length(old_row->'encargo'->'ocIds'),0)>0) then raise exception 'Cobrar un pedido conserva su precio, estado e imputación original.' using errcode='42501';end if;
 end if;
 if model_table='pedido_venta_items' and op='order.confirm' and old_row is not null and v is distinct from o then raise exception 'Confirmar no permite modificar el presupuesto original.' using errcode='42501';end if;
 if model_table='acopios' and old_row is not null then
  if (v-array['historial','metadata']) is distinct from (o-array['historial','metadata']) or
   (coalesce(v->'metadata','{}')-'devoluciones') is distinct from (coalesce(o->'metadata','{}')-'devoluciones') then raise exception 'El acopio conserva cliente, compra, sucursal e importe original.' using errcode='42501';end if;
 end if;
 if model_table='movimientos_manuales' and old_row is null and op='cash.reverse' then
  new_row=jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')||jsonb_build_object('motivoReverso',nullif(current_setting('peuser.operation_context',true),'')::jsonb->>'reason','reversadoPorId',auth.uid(),'reversadoEn',clock_timestamp()));
 end if;

 if verb='DELETE' and model_table in('ventas','pedidos_venta','cierres_caja','asistencias','stock_sucursal','acopio_materiales','orden_compra_items') then raise exception 'Este registro se conserva para auditoría.' using errcode='42501';end if;
 if old_row is not null and model_table in('venta_items','pedido_venta_items','presupuesto_items','acopio_materiales','orden_compra_items','entrega_items','caja_movimientos') then
  select business_internal.operation_after(m.definition->>'parent',new_row->>(m.definition->'columns'->'__parent'->>'column')) into parent from business_internal.models m where table_name=model_table;
  if verb='UPDATE' and exists(select 1 from business_internal.models m where table_name=model_table and old_row->>(m.definition->'columns'->'__parent'->>'column') is distinct from new_row->>(m.definition->'columns'->'__parent'->>'column')) then raise exception 'No se puede mover una línea entre documentos.' using errcode='42501';end if;
 end if;
 if model_table='ventas' and old_row is not null and old_row->>'estado' in('pagado','pendiente_pago') then
  if verb<>'UPDATE' or (v-array['estado','fecha_cobro','medio_pago','cobrado_por','vuelto','metadata']) is distinct from (o-array['estado','fecha_cobro','medio_pago','cobrado_por','vuelto','metadata']) then raise exception 'Los importes y artículos de una venta cobrada son históricos.' using errcode='42501';end if;
  if (coalesce(v->'metadata','{}')-array['devoluciones','cobroDomicilio','fechaDespacho']) is distinct from (coalesce(o->'metadata','{}')-array['devoluciones','cobroDomicilio','fechaDespacho']) then raise exception 'Los datos originales de la venta cobrada no se modifican.' using errcode='42501';end if;
  if new_row->>'estado' is distinct from old_row->>'estado' and not(op='sale.collect' and old_row->>'estado'='pendiente_pago' and new_row->>'estado'='pagado') then raise exception 'La venta cobrada solo admite cobros pendientes o devoluciones autorizadas.' using errcode='42501';end if;
  if op not in('sale.collect','sale.return','transfer.verify','delivery.edit') and v is distinct from o then raise exception 'Operación inválida sobre venta cobrada.' using errcode='42501';end if;
 end if;
 if model_table='venta_items' then
  if exists(select 1 from public.ventas where numero=coalesce((new_row->>'venta_numero')::bigint,(old_row->>'venta_numero')::bigint) and coalesce(business_internal.operation_before('ventas',numero::text)->>'estado',estado) in('pagado','pendiente_pago')) and v is distinct from o then raise exception 'No se cambian los artículos de una venta cobrada.' using errcode='42501';end if;
 end if;
 if model_table='pedidos_venta' and old_row is not null and old_row->>'etapa' not in('presupuesto','rechazado') then
  if (v-array['etapa','fecha_entregado','fecha_confirmacion','fecha_recibido','fecha_llegada_estimada','entrega','historial','encargo','metadata','observaciones']) is distinct from (o-array['etapa','fecha_entregado','fecha_confirmacion','fecha_recibido','fecha_llegada_estimada','entrega','historial','encargo','metadata','observaciones']) then raise exception 'Los importes del pedido confirmado son históricos.' using errcode='42501';end if;
  if (coalesce(new_row->'metadata','{}')-array['historial','encargo','entregaId','acopioId','cobroDomicilio','fechaDespacho','notificacionProveedor','ocIds']) is distinct from
     (coalesce(old_row->'metadata','{}')-array['historial','encargo','entregaId','acopioId','cobroDomicilio','fechaDespacho','notificacionProveedor','ocIds']) then raise exception 'No se modifican los datos originales del pedido confirmado.' using errcode='42501';end if;
 end if;
 if model_table='pedido_venta_items' then
  if exists(select 1 from public.pedidos_venta where numero=coalesce((new_row->>'pedido_numero')::bigint,(old_row->>'pedido_numero')::bigint) and coalesce(business_internal.operation_before('pedidos_venta',numero::text)->>'etapa',etapa) not in('presupuesto','rechazado')) and v is distinct from o then raise exception 'No se cambian artículos de un pedido confirmado.' using errcode='42501';end if;
 end if;
 if model_table='cierres_caja' then
  if old_row->>'estado'='controlado' and v is distinct from o then raise exception 'El cierre aprobado es inmutable.' using errcode='42501';end if;
  if new_row->>'estado'='controlado' or (new_row->>'controlado_por') is not null or (new_row->>'fecha_control') is not null then
   if op<>'cash.approve' or not public.business_can('cierreFinalCaja') then raise exception 'El control final exige cierreFinalCaja.' using errcode='42501';end if;
  end if;
 end if;
 if model_table='stock_sucursal' and old_row is not null and (v-array['cantidad']) is distinct from (o-array['cantidad']) then raise exception 'El saldo no se puede reasignar a otro producto o sucursal.' using errcode='42501';end if;
 if model_table='acopio_materiales' and old_row is not null then
  if ((v-array['retirado']) is distinct from (o-array['retirado']) or (new_row->>'retirado')::numeric<(old_row->>'retirado')::numeric) and not(op='sale.return' and (v-'comprado')=(o-'comprado') and (new_row->>'comprado')::numeric between (old_row->>'retirado')::numeric and (old_row->>'comprado')::numeric) then raise exception 'Un retiro no modifica la compra ni revierte cantidades anteriores.' using errcode='42501';end if;
 end if;
 if model_table='caja_movimientos' and old_row is not null then
  if op='cash.close' and verb='DELETE' then return old_row;end if;
  if v is distinct from o then raise exception 'El movimiento del turno es inmutable.' using errcode='42501';end if;
 end if;
 if model_table='empleados' and not(public.business_can('empleadosGestionar') or public.business_can('sueldosGestionar')) then raise exception 'Marcar asistencia no permite editar puestos ni condiciones laborales.' using errcode='42501';end if;
 if model_table='adelantos_sueldo' and not(public.business_can('adelantosGestionar') or public.business_can('sueldosGestionar')) then raise exception 'Registrar adelantos requiere permiso específico.' using errcode='42501';end if;
 if model_table='roles' and not exists(select 1 from public.perfiles where id=auth.uid() and rol_id='dueno') and verb<>'DELETE' then
  select r.acciones,r.modulos into role_actions,role_modules from public.roles r join public.perfiles p on p.rol_id=r.id where p.id=auth.uid();
  if old_row is not null and (not coalesce(array(select jsonb_array_elements_text(old_row->'acciones'))<@role_actions,false) or not coalesce(array(select jsonb_array_elements_text(old_row->'modulos'))<@role_modules,false)) then raise exception 'No podés editar un rol con permisos superiores a los tuyos.' using errcode='42501';end if;
  if not coalesce(array(select jsonb_array_elements_text(new_row->'acciones'))<@role_actions,false) or not coalesce(array(select jsonb_array_elements_text(new_row->'modulos'))<@role_modules,false) then raise exception 'No podés conceder permisos que no tenés.' using errcode='42501';end if;
 end if;
 if model_table='notificaciones' and old_row is not null then
  if verb='DELETE' and not public.business_can('gestionarConfig') then raise exception 'Los avisos se marcan leídos, no se eliminan.' using errcode='42501';end if;
  if op='data.edit' then
   if (v-'leido_por') is distinct from (o-'leido_por') or
    not coalesce((old_row->'leido_por')<@(new_row->'leido_por'),false) or
    exists(select 1 from jsonb_array_elements_text(coalesce(new_row->'leido_por','[]')) u where u<>auth.uid()::text and not coalesce(old_row->'leido_por','[]')?u) then raise exception 'Solo podés marcar tu propia lectura del aviso.' using errcode='42501';end if;
  end if;
 end if;
 if new_row is not null and old_row is null and new_row?'usuario' then new_row=jsonb_set(new_row,'{usuario}',to_jsonb(actor));end if;
 return new_row;
end $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
