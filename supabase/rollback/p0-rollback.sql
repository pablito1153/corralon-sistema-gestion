-- ROLLBACK de las 4 migraciones P0 (ensayado sobre una copia restaurada de producción).
-- Conserva las tablas/funciones aditivas y TODOS los datos (excesos autorizados, eventos de cierres, cargos de reclamos).
-- Restaura las 6 funciones parcheadas a su definición previa y los permisos de roles. No toca movimientos financieros.
begin;
drop trigger if exists protect_credit_permissions on public.roles;
CREATE OR REPLACE FUNCTION business_internal.authorize_operation(operation text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 when 'cheque.manage' then array['chequesGestionar'] when 'branch.manage' then array['gestionarSucursales'] when 'delivery.stock' then array['entregaEstado','hojaReparto'] when 'payroll.advance.void' then array[]::text[] when 'provider.void_payment' then array[]::text[] when 'delivery.edit' then array['pedidoGestionar','entregaEstado','hojaReparto']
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
 if operation in('payroll.advance.void','provider.void_payment') then perform business_internal.require_void_authority();end if;
 if permissions is null or (cardinality(permissions)>0 and not exists(select 1 from unnest(permissions) p where public.business_can(p))) then
  raise exception 'Tu rol no permite la operación %.',operation using errcode='42501';
 end if;
end $function$
;
CREATE OR REPLACE FUNCTION business_internal.guard_cash_record(model_table text, old_row jsonb, new_row jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare op text=business_internal.current_operation();session_value jsonb;detail jsonb;actor text;expected_value numeric;counted numeric;recount numeric;ctx jsonb=coalesce(nullif(current_setting('peuser.operation_context',true),'')::jsonb,'{}');
begin
 select nombre into actor from public.perfiles where id=auth.uid();
 if model_table='cajas' then
  if op='branch.manage' and old_row is null and not coalesce((new_row->>'abierta')::boolean,false) then null;
  elsif op='cash.open' then
   if coalesce((old_row->>'abierta')::boolean,false) or not coalesce((new_row->>'abierta')::boolean,false) then raise exception 'La caja ya está abierta o la apertura es inválida.' using errcode='22023';end if;
   new_row=new_row||jsonb_build_object('usuario',actor,'fecha_apertura',(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date,'hora_apertura',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','HH24:MI'));
   new_row=jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')||jsonb_build_object('sesionId',gen_random_uuid(),'abiertaPorId',auth.uid(),'abiertaEn',clock_timestamp()));
  elsif op='cash.close' then
   if not coalesce((old_row->>'abierta')::boolean,false) or coalesce((new_row->>'abierta')::boolean,false) then raise exception 'La caja no tiene un turno abierto para rendir.' using errcode='22023';end if;
   new_row=old_row||jsonb_build_object('abierta',false,'metadata',coalesce(old_row->'metadata','{}')||jsonb_build_object('fondoSugerido',new_row->'metadata'->'fondoSugerido'));
  elsif business_internal.record_value(old_row) is distinct from business_internal.record_value(new_row) then raise exception 'La sesión se abre o se rinde mediante su operación específica.' using errcode='42501';end if;
 end if;
 if model_table='cierres_caja' then
  if old_row is null then
   if op<>'cash.close' or new_row->>'estado' is distinct from 'pendiente_control' then raise exception 'Primero se rinde el turno; luego se aprueba.' using errcode='42501';end if;
   select business_internal.operation_before('cajas',c.id) into session_value from public.cajas c where c.canal=new_row->>'canal' and c.sucursal=new_row->>'sucursal';
   if not coalesce((session_value->>'abierta')::boolean,false) then raise exception 'El turno ya no está abierto.' using errcode='22023';end if;
   if exists(select 1 from public.cierres_caja c where c.metadata->>'sesionId'=session_value->'metadata'->>'sesionId' and c.id<>new_row->>'id') then raise exception 'El turno ya fue rendido.' using errcode='23505';end if;
   detail=business_internal.cash_session_snapshot(session_value);
   expected_value=(detail->'totals'->'efectivo'->>'esperado')::numeric;counted=(new_row->>'contado')::numeric;
   if not business_internal.finite_amount(counted) or not business_internal.finite_amount((new_row->>'fondo_siguiente')::numeric) or (new_row->>'fondo_siguiente')::numeric>counted then raise exception 'Contado o fondo inválido.' using errcode='22023';end if;
   new_row=new_row||jsonb_build_object('otros_medios',(select coalesce(jsonb_object_agg(v->>'medio',coalesce((v->>'neto')::numeric,0)),'{}') from jsonb_array_elements(detail->'totals'->'medios') v where v->>'medio'<>'Efectivo'));
   new_row=jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')-'movimientos');
   new_row=new_row||jsonb_build_object('usuario',actor,'fecha',session_value->'fecha_apertura','turno',session_value->'turno','monto_inicial',session_value->'monto_inicial','esperado',expected_value,'diferencia',round(counted-expected_value,2),'controlado_por',null,'fecha_control',null,'recontado',null);
   new_row=jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')||jsonb_build_object('detalleCierre',detail,'sesionId',session_value->'metadata'->'sesionId','rendidoPorId',auth.uid(),'rendidoEn',clock_timestamp(),'fechaCierre',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','DD/MM/YYYY'),'horaCierre',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','HH24:MI')));
  else
   if op<>'cash.approve' or old_row->>'estado'<>'pendiente_control' or new_row->>'estado'<>'controlado' or not public.business_can('cierreFinalCaja') then raise exception 'La aprobación final requiere un cierre pendiente y cierreFinalCaja.' using errcode='42501';end if;
   if (business_internal.record_value(new_row)-array['estado','controlado_por','fecha_control','recontado','metadata']) is distinct from (business_internal.record_value(old_row)-array['estado','controlado_por','fecha_control','recontado','metadata']) then raise exception 'Aprobar no permite cambiar la rendición original.' using errcode='42501';end if;
   if (coalesce(new_row->'metadata','{}')-array['obsControl','diferenciaControl','controladoPorId','controladoEn','verificacion']) is distinct from (coalesce(old_row->'metadata','{}')-array['obsControl','diferenciaControl','controladoPorId','controladoEn','verificacion']) then raise exception 'El corte original del cierre se conserva.' using errcode='42501';end if;
   recount=(new_row->>'recontado')::numeric;
   if not business_internal.finite_amount(recount) then raise exception 'Recuento inválido.' using errcode='22023';end if;
   new_row=new_row||jsonb_build_object('controlado_por',actor,'fecha_control',(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date);
   new_row=jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')||jsonb_build_object('controladoPorId',auth.uid(),'controladoEn',clock_timestamp(),'diferenciaControl',round(recount-(old_row->>'esperado')::numeric,2)));
  end if;
 end if;
 return new_row;
end $function$
;
CREATE OR REPLACE FUNCTION business_internal.guard_critical_record(model_table text, verb text, old_row jsonb, new_row jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare op text=business_internal.current_operation();v jsonb=business_internal.record_value(new_row);o jsonb=business_internal.record_value(old_row);parent jsonb;actor text;allowed_fields text[];role_actions text[];role_modules text[];
begin
 if verb='INSERT' and old_row is not null then verb='UPDATE';end if;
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
  if exists(select 1 from public.pedidos_venta where numero=coalesce((new_row->>'pedido_numero')::bigint,(old_row->>'pedido_numero')::bigint) and coalesce(business_internal.operation_before('pedidos_venta',numero::text)->>'etapa',etapa) not in('presupuesto','rechazado') and not exists(select 1 from public.auditoria au where au.solicitud_id=business_internal.current_request() and au.tabla='pedidos_venta' and au.registro=numero::text and au.operacion='INSERT')) and v is distinct from o then raise exception 'No se cambian artículos de un pedido confirmado.' using errcode='42501';end if;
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
 if model_table='cheques' and op='cheque.manage' and (old_row is null or (v-array['estado','endosado_a','proveedor_id','historial','metadata']) is distinct from (o-array['estado','endosado_a','proveedor_id','historial','metadata'])) then raise exception 'Un cheque solo cambia de estado; su importe y datos originales no se modifican.' using errcode='42501';end if;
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
end $function$
;
CREATE OR REPLACE FUNCTION business_internal.operation_table_allowed(operation text, model_table text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select operation='product.rename' or (model_table='notificaciones' and operation<>'') or coalesce(('{"data.edit":["sucursales","roles","categorias","unidades","zonas_entrega","listas_precios","descuentos_cantidad","configuracion_empresa","clientes","proveedores","obras","productos","producto_proveedores","combos","combo_componentes","historial_precios","notificaciones","stock_sucursal"],"sale.prepare":["ventas","venta_items","presupuestos"],"sale.quote":["presupuestos","presupuesto_items"],"sale.collect":["ventas","venta_items","venta_pagos","movimientos_caja","cuenta_corriente_movimientos","cheques","cajas","caja_movimientos","stock_sucursal","movimientos_stock","acopios","acopio_materiales","acopio_pagos","entregas","entrega_items","ordenes_compra","orden_compra_items","movimientos_proveedor"],"sale.cancel":["ventas"],"sale.return":["ventas","venta_items","notas_credito","nota_credito_items","stock_sucursal","movimientos_stock","acopios","acopio_materiales","cuenta_corriente_movimientos","caja_movimientos"],"order.prepare":["pedidos_venta","pedido_venta_items"],"order.confirm":["pedidos_venta","pedido_venta_items","pedido_venta_pagos","movimientos_caja","cuenta_corriente_movimientos","caja_movimientos","cheques","stock_sucursal","movimientos_stock","acopios","acopio_materiales","entregas","entrega_items","ordenes_compra","orden_compra_items","movimientos_proveedor"],"order.collect":["pedidos_venta","pedido_venta_pagos","movimientos_caja","cuenta_corriente_movimientos","caja_movimientos","cheques","entregas","acopios","acopio_pagos","ordenes_compra","orden_compra_items","movimientos_proveedor","stock_sucursal","movimientos_stock"],"order.cancel":["pedidos_venta","ordenes_compra","movimientos_proveedor","movimientos_manuales","caja_movimientos"],"order.progress":["pedidos_venta","entregas","entrega_items"],"order.acopio":["pedidos_venta","acopios","acopio_materiales","stock_sucursal","movimientos_stock"],"acopio.retire":["acopios","acopio_materiales","stock_sucursal","movimientos_stock","entregas","entrega_items"],"acopio.collect":["acopios","acopio_pagos","movimientos_caja","cuenta_corriente_movimientos","caja_movimientos","cheques"],"stock.adjust":["stock_sucursal","movimientos_stock"],"stock.transfer":["stock_sucursal","movimientos_stock"],"stock.exchange":["intercambios_stock","stock_sucursal","movimientos_stock"],"purchase.edit":["ordenes_compra","orden_compra_items","movimientos_proveedor","pedidos_venta","ventas"],"purchase.receive":["ordenes_compra","orden_compra_items","stock_sucursal","movimientos_stock","movimientos_proveedor","pedidos_venta","ventas"],"provider.record":["movimientos_proveedor","ordenes_compra"],"provider.pay":["movimientos_proveedor","movimientos_manuales","caja_movimientos","cheques"],"account.collect":["cuenta_corriente_movimientos","movimientos_caja","caja_movimientos","cheques"],"account.compensate":["cuenta_corriente_movimientos"],"cash.open":["cajas","caja_movimientos"],"cash.entry":["movimientos_manuales","caja_movimientos"],"cash.close":["cajas","caja_movimientos","cierres_caja"],"cash.approve":["cierres_caja"],"cash.reverse":["movimientos_manuales","caja_movimientos"],"transfer.verify":["movimientos_caja","cuenta_corriente_movimientos","venta_pagos","pedido_venta_pagos","acopio_pagos","caja_movimientos","entregas"],"attendance.clock":["asistencias"],"attendance.correct":["asistencias"],"employee.manage":["empleados"],"payroll.advance.void":["adelantos_sueldo","movimientos_manuales","caja_movimientos"],"provider.void_payment":["movimientos_proveedor","cheques"],"payroll.advance":["adelantos_sueldo","movimientos_manuales","caja_movimientos"],"payroll.pay":["liquidaciones_sueldo","adelantos_sueldo","movimientos_manuales","caja_movimientos"],"transport.edit":["fletes","trabajos_transporte","viajes_proveedor","adelantos_chofer","movimientos_transporte","vehiculos","movimientos_manuales","caja_movimientos"],"transport.settle":["pagos_chofer","fletes","trabajos_transporte","viajes_proveedor","adelantos_chofer","movimientos_manuales","caja_movimientos"],"cheque.manage":["cheques","cuenta_corriente_movimientos"],"branch.manage":["sucursales","cajas","stock_sucursal"],"delivery.stock":["entregas","stock_sucursal","movimientos_stock"],"delivery.edit":["entregas","entrega_items","hojas_reparto","hoja_reparto_entregas","pedidos_venta","vehiculos"]}'::jsonb->operation)?model_table,false)
$function$
;
CREATE OR REPLACE FUNCTION business_internal.validate_cash_operation(operation text, operation_context jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record;v jsonb;source_value jsonb;session_value jsonb;id_value text;channel text;source_kind text;expected_value numeric;existing_count integer;
begin
 for r in select * from business_internal.changed_records('cajas') loop
  channel=r.after_value->>'canal';
  if not public.business_can(case when channel='pos' then 'cajaPos' else 'cajaPedidos' end) then raise exception 'Sin permiso para esta caja.' using errcode='42501';end if;
  if operation='cash.close' and not exists(select 1 from business_internal.changed_records('cierres_caja') c where c.before_value is null and c.after_value->>'canal'=channel and c.after_value->>'sucursal'=r.after_value->>'sucursal') then raise exception 'Cerrar una sesión exige rendirla en la misma transacción.' using errcode='22023';end if;
 end loop;
 for r in select * from business_internal.changed_records('caja_movimientos') loop
  if r.after_value is null then
   if operation<>'cash.close' or not exists(select 1 from business_internal.changed_records('cajas') c where c.record_id=r.before_value->>'caja_id' and (c.before_value->>'abierta')::boolean and not(c.after_value->>'abierta')::boolean) then raise exception 'No se puede retirar un movimiento del turno.' using errcode='42501';end if;
   continue;
  end if;
  if r.before_value is not null then continue;end if;
  v=r.after_value;
  select to_jsonb(c) into session_value from public.cajas c where id=v->>'caja_id';
  if not coalesce((session_value->>'abierta')::boolean,false) then raise exception 'La caja debe estar abierta.' using errcode='22023';end if;
  if not public.business_can(case session_value->>'canal' when 'pos' then 'cajaPos' else 'cajaPedidos' end) then raise exception 'Sin permiso para esta caja.' using errcode='42501';end if;
  source_value=null;source_kind=null;
  if v->>'tipo'='apertura' and operation='cash.open' then
   if (select count(*) from public.caja_movimientos m where m.caja_id=v->>'caja_id' and m.tipo='apertura')<>1 or v->>'medio_pago'<>'Efectivo' then raise exception 'La apertura genera un solo fondo en efectivo.' using errcode='42501';end if;
   expected_value=(session_value->>'monto_inicial')::numeric;
  elsif v->'metadata'?'movimientoId' then
   id_value=v->'metadata'->>'movimientoId';source_kind='cobro';select to_jsonb(m) into source_value from public.movimientos_caja m where id=id_value;expected_value=(source_value->>'monto')::numeric;
   if source_value->>'sucursal' is distinct from session_value->>'sucursal' or coalesce(source_value->>'canal','pos') is distinct from session_value->>'canal' or v->>'medio_pago' is distinct from source_value->>'medio_pago' then raise exception 'El cobro corresponde a otra caja o medio.' using errcode='42501';end if;
  elsif v->'metadata'?'manualId' then
   id_value=v->'metadata'->>'manualId';source_kind='manual';select to_jsonb(m) into source_value from public.movimientos_manuales m where id=id_value;
   expected_value=coalesce((source_value->'metadata'->'pagosReintegro'->coalesce((v->'metadata'->>'parte')::integer,0)->>'monto')::numeric,(source_value->>'monto')::numeric);
   if v->>'medio_pago' is distinct from coalesce(source_value->'metadata'->'pagosReintegro'->coalesce((v->'metadata'->>'parte')::integer,0)->>'medio',source_value->'metadata'->>'medioPago','Efectivo') then raise exception 'El medio de caja debe coincidir con su asiento de origen.' using errcode='42501';end if;
   if source_value->>'sucursal' is distinct from session_value->>'sucursal' or coalesce(source_value->>'caja','pos') is distinct from session_value->>'canal' or v->>'tipo' is distinct from source_value->>'tipo' then raise exception 'El asiento corresponde a otra caja o tipo.' using errcode='42501';end if;
  elsif v->'metadata'?'notaCreditoId' then
   id_value=v->'metadata'->>'notaCreditoId';source_kind='devolucion';select to_jsonb(n) into source_value from public.notas_credito n where id=id_value;expected_value=(source_value->>'total')::numeric;
   if v->>'tipo'<>'egreso' or source_value->>'sucursal' is distinct from session_value->>'sucursal' then raise exception 'Reintegro de otra caja.' using errcode='42501';end if;
  else raise exception 'El movimiento del turno necesita un asiento o documento de origen.' using errcode='42501';end if;

  if source_kind='cobro' then
   if v->>'tipo' not in('venta','ingreso') or coalesce((v->'metadata'->>'recargo')::numeric,0) is distinct from coalesce((source_value->>'recargo')::numeric,0) then raise exception 'El turno debe reflejar el sentido y recargo del cobro original.' using errcode='42501';end if;
   if operation='transfer.verify' then
    if not exists(select 1 from business_internal.changed_records('movimientos_caja') x where x.record_id=id_value and x.before_value is not null and x.after_value->>'acreditacion'='acreditada') then raise exception 'El evento exige acreditar un cobro en la misma operación.' using errcode='42501';end if;
   elsif business_internal.operation_before('movimientos_caja',id_value) is not null then raise exception 'No se puede volver a ingresar un cobro histórico a otro turno.' using errcode='42501';end if;
  elsif source_kind='manual' and business_internal.operation_before('movimientos_manuales',id_value) is not null then raise exception 'El turno no puede repetir un asiento histórico.' using errcode='42501';
  elsif source_kind='devolucion' and business_internal.operation_before('notas_credito',id_value) is not null then raise exception 'La devolución ya fue contabilizada.' using errcode='42501';end if;

  if expected_value is null or (v->>'monto')::numeric is distinct from expected_value then raise exception 'El importe no coincide con su origen.' using errcode='42501';end if;
  if source_kind is not null and exists(select 1 from public.caja_movimientos m where m.id<>v->>'id' and m.caja_id=v->>'caja_id' and
    coalesce(m.metadata->>'movimientoId',m.metadata->>'manualId',m.metadata->>'notaCreditoId')=id_value and coalesce(m.metadata->>'parte','0')=coalesce(v->'metadata'->>'parte','0') and coalesce(m.metadata->>'acreditacionEvento','false')=coalesce(v->'metadata'->>'acreditacionEvento','false')) then raise exception 'El asiento ya está vinculado al turno.' using errcode='23505';end if;
  if operation<>'transfer.verify' and coalesce((v->'metadata'->>'acreditacionEvento')::boolean,false) then raise exception 'Acreditar exige su permiso específico.' using errcode='42501';end if;
 end loop;

 -- A ledger entry cannot be omitted from an open cash turn by omitting the browser cache.
 for r in select * from business_internal.changed_records('movimientos_caja') where before_value is null loop
  v=r.after_value;
  select to_jsonb(c) into session_value from public.cajas c where canal=coalesce(v->>'canal','pos') and sucursal=v->>'sucursal' and abierta;
  if session_value is null or not exists(select 1 from business_internal.changed_records('caja_movimientos') x where x.before_value is null and x.after_value->>'caja_id'=session_value->>'id' and x.after_value->'metadata'->>'movimientoId'=r.record_id) then raise exception 'El cobro debe ingresar al turno abierto de su caja.' using errcode='42501';end if;
 end loop;
 for r in select * from business_internal.changed_records('movimientos_manuales') where before_value is null and after_value->>'caja' in('pos','pedidos') loop
  v=r.after_value;
  select to_jsonb(c) into session_value from public.cajas c where canal=v->>'caja' and sucursal=v->>'sucursal' and abierta;
  if session_value is null or not exists(select 1 from business_internal.changed_records('caja_movimientos') x where x.before_value is null and x.after_value->>'caja_id'=session_value->>'id' and x.after_value->'metadata'->>'manualId'=r.record_id) then raise exception 'El asiento de caja y su turno se registran juntos.' using errcode='42501';end if;
 end loop;

 if operation='cash.reverse' then
  id_value=operation_context->>'sourceId';
  select to_jsonb(m) into source_value from public.movimientos_manuales m where id=id_value for update;
  if coalesce(source_value->>'categoria','')<>'' or coalesce(source_value->'metadata','{}') ?| array['reversoDe','sueldoId','empleadoId','proveedorId','pagoProveedorId'] or source_value->>'descripcion' like 'Reintegro por cancelación%' then raise exception 'Este documento se corrige desde su operación específica.' using errcode='42501';end if;
  if source_value is null or length(trim(coalesce(operation_context->>'reason','')))<3 or not public.business_branch_allowed(source_value->>'sucursal') then raise exception 'Elegí un asiento propio y un motivo para revertirlo.' using errcode='22023';end if;
  if exists(select 1 from public.movimientos_manuales where metadata->>'reversoDe'=id_value and business_internal.operation_before('movimientos_manuales',id) is not null) then raise exception 'Este asiento ya tiene reverso.' using errcode='23505';end if;
  select count(*) into existing_count from business_internal.changed_records('movimientos_manuales') where before_value is null;
  if existing_count<>1 then raise exception 'El reverso genera un único asiento compensatorio.';end if;
  for r in select * from business_internal.changed_records('movimientos_manuales') where before_value is null loop
   if (r.after_value->>'monto')::numeric<>(source_value->>'monto')::numeric or r.after_value->>'sucursal' is distinct from source_value->>'sucursal' or r.after_value->>'caja' is distinct from source_value->>'caja' or
      r.after_value->>'tipo' is distinct from (case source_value->>'tipo' when 'ingreso' then 'egreso' else 'ingreso' end) or r.after_value->'metadata'->>'reversoDe' is distinct from id_value then raise exception 'El reverso debe compensar exactamente el asiento original.' using errcode='42501';end if;
  end loop;
 end if;
end $function$
;
CREATE OR REPLACE FUNCTION business_internal.validate_payment_links(operation text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r record;t text;s jsonb;p jsonb;m jsonb;o jsonb;client_id text;parent_id text;
 amount numeric;paid numeric;expected_value numeric;balance numeric;limit_value numeric;medium text;parent_col text;parent_table text;cash_ids text[];cc record;
begin
 for r in select * from business_internal.changed_records('movimientos_caja') loop
  m=r.after_value;if m is null then continue;end if;
  medium=m->>'medio_pago';amount=(m->>'monto')::numeric;
  if r.before_value is null then
   if amount<=0 or not business_internal.finite_amount(amount) then raise exception 'El cobro debe ser positivo y finito.' using errcode='22023';end if;
   if medium not in('Efectivo','Transferencia','Billetera virtual / QR','E-cheq','Tarjeta','Cheque','Cuenta corriente','Saldo a favor','Nota de crédito') then raise exception 'Medio de pago inválido.' using errcode='22023';end if;
   if medium in('Transferencia','Billetera virtual / QR','E-cheq') and m->>'acreditacion' is distinct from 'pendiente' then raise exception 'Una transferencia nueva se registra pendiente de verificación.' using errcode='42501';end if;
   if medium not in('Transferencia','Billetera virtual / QR','E-cheq') and coalesce(m->>'acreditacion','')<>'' then raise exception 'El medio no admite acreditación.' using errcode='22023';end if;
   if coalesce(m->'metadata','{}') ?| array['verificadoPor','verificadoPorId','verificadoEn','fechaVerificacion','horaVerificacion'] then raise exception 'La identidad de verificación la registra el servidor.' using errcode='42501';end if;
   if m->>'tipo'='venta' then
    select to_jsonb(v) into s from public.ventas v where numero=(m->>'pedido_numero')::bigint;
    -- An acopio payment remains linked to its original purchase.
    if operation='acopio.collect' then
     select x.after_value into p from business_internal.changed_records('acopios') x where x.after_value->>'pedido_numero'=m->>'pedido_numero' limit 1;
     if p is null then select to_jsonb(a) into p from public.acopios a where a.pedido_numero=(m->>'pedido_numero')::bigint and exists(select 1 from business_internal.changed_records('acopio_pagos') x where x.after_value->>'acopio_id'=a.id);end if;
     if p is null then raise exception 'El cobro debe corresponder a un acopio.' using errcode='42501';end if;
     s=p;client_id=s->>'cliente_id';
    else
     if s is null or operation<>'sale.collect' or not exists(select 1 from business_internal.changed_records('ventas') x where x.record_id=s->>'numero') then raise exception 'El cobro exige una venta y su operación de cobro.' using errcode='42501';end if;
     client_id=s->>'cliente_id';
    end if;
   elsif m->>'tipo'='cobro_pedido' then
    select to_jsonb(v) into s from public.pedidos_venta v where numero=(m->>'pedido_venta_numero')::bigint;
    client_id=s->>'cliente_id';
    if s is null or operation not in('order.confirm','order.collect') then raise exception 'Cobro sin pedido autorizado.' using errcode='42501';end if;
   elsif m->>'tipo'='cobro_cc' then
    client_id=m->'metadata'->>'clienteId';select to_jsonb(c) into s from public.clientes c where id=client_id;
    if operation not in('account.collect','sale.collect') or medium in('Cuenta corriente','Saldo a favor','Nota de crédito') then raise exception 'Un pago de cuenta exige un ingreso real.' using errcode='42501';end if;
   else raise exception 'Tipo de cobro inválido.' using errcode='22023';end if;
   if client_id is null or not exists(select 1 from public.clientes where id=client_id) then raise exception 'Falta el cliente del cobro.' using errcode='22023';end if;
   if m->>'tipo'<>'cobro_cc' and (m->>'sucursal' is distinct from s->>'sucursal' or m->>'canal' is distinct from case when m->>'tipo'='cobro_pedido' then 'pedidos' else 'pos' end) then raise exception 'La caja no coincide con el documento.' using errcode='42501';end if;
   if medium in('Cuenta corriente','Saldo a favor') then
    select limite_credito into limit_value from public.clientes where id=client_id;
    select coalesce(sum(case when x.tipo='venta' then x.monto else -x.monto end),0) into balance from public.cuenta_corriente_movimientos x where x.cliente_id=client_id;
    if medium='Cuenta corriente' and (coalesce(limit_value,0)<=0 or (balance>limit_value and not public.business_can('ctaCteLimite'))) then raise exception 'Cuenta corriente no habilitada o límite excedido.' using errcode='42501';end if;
    if medium='Saldo a favor' and balance>0 then raise exception 'El saldo a favor disponible no cubre el pago.' using errcode='22023';end if;
   end if;
   if medium='Nota de crédito' then
    select to_jsonb(n) into p from public.notas_credito n where n.metadata->>'cambioPedido'=m->>'pedido_numero' and n.cliente_id=client_id;
    if p is null or amount>(p->>'total')::numeric or exists(select 1 from public.movimientos_caja x where x.id<>r.record_id and x.medio_pago='Nota de crédito' and x.pedido_numero=(m->>'pedido_numero')::bigint) then raise exception 'Crédito de devolución inválido o ya utilizado.' using errcode='42501';end if;
   end if;
  else
   if operation<>'transfer.verify' or not public.business_can('verificarTransferencias') or medium not in('Transferencia','Billetera virtual / QR','E-cheq') then raise exception 'Cambiar una acreditación exige verificarTransferencias.' using errcode='42501';end if;
  end if;
 end loop;

 foreach t in array array['venta_pagos','pedido_venta_pagos','acopio_pagos'] loop
  parent_col=case t when 'venta_pagos' then 'venta_numero' when 'pedido_venta_pagos' then 'pedido_numero' else 'acopio_id' end;
  parent_table=case t when 'venta_pagos' then 'ventas' when 'pedido_venta_pagos' then 'pedidos_venta' else 'acopios' end;
  for r in select * from business_internal.changed_records(t) loop
   if r.after_value is null then continue;end if;
   p=r.after_value;parent_id=p->>parent_col;s=business_internal.operation_after(parent_table,parent_id);
   if s is null then raise exception 'Recibo sin documento de origen.' using errcode='22023';end if;
   if r.before_value is null then
    if operation not in('sale.collect','order.confirm','order.collect','acopio.collect') then raise exception 'Un recibo exige una operación de cobro.' using errcode='42501';end if;
    if p->>'medio'='Nota de crédito' then
     select to_jsonb(x) into m from public.movimientos_caja x where x.pedido_numero=(s->>'numero')::bigint and x.medio_pago='Nota de crédito';
    else
     m=business_internal.operation_after('movimientos_caja',p->'metadata'->>'movimientoId');
    end if;
    if m is null or business_internal.operation_before('movimientos_caja',m->>'id') is not null or (m->>'monto')::numeric is distinct from (p->>'monto')::numeric or not (p->>'medio'=m->>'medio_pago' or (t='acopio_pagos' and p->>'medio' like (m->>'medio_pago')||' %')) then raise exception 'El recibo y su cobro deben coincidir en importe y medio dentro de la misma operación.' using errcode='42501';end if;
    if t='venta_pagos' and m->>'pedido_numero' is distinct from parent_id or t='pedido_venta_pagos' and m->>'pedido_venta_numero' is distinct from parent_id or t='acopio_pagos' and m->>'pedido_numero' is distinct from s->>'pedido_numero' then raise exception 'El recibo corresponde a otra compra.' using errcode='42501';end if;
    if t='acopio_pagos' then
     select coalesce(sum(monto),0) into paid from public.acopio_pagos where acopio_id=parent_id;
     if paid>(s->>'total_venta')::numeric+0.01 then raise exception 'El pago supera el saldo del acopio.' using errcode='22023';end if;
    end if;
   elsif operation='transfer.verify' then
    if not exists(select 1 from business_internal.changed_records('movimientos_caja') x where x.before_value is not null and
      x.after_value->>'medio_pago'=p->>'medio' and (x.after_value->>'monto')::numeric=(p->>'monto')::numeric and
      (case t when 'pedido_venta_pagos' then x.after_value->>'pedido_venta_numero'=parent_id when 'venta_pagos' then x.after_value->>'pedido_numero'=parent_id else x.after_value->>'pedido_numero'=s->>'pedido_numero' end) and
      x.after_value->>'acreditacion'=coalesce(p->>'acreditacion',p->'metadata'->>'acreditacion')) then raise exception 'El recibo solo refleja una verificación real de su cobro.' using errcode='42501';end if;
   end if;
  end loop;
 end loop;
 -- Exactly one new receipt for each sale/order cash payment; no fabricated or duplicate receipt.
 for r in select * from business_internal.changed_records('movimientos_caja') where before_value is null and after_value->>'tipo' in('venta','cobro_pedido') loop
  if operation='acopio.collect' then t='acopio_pagos';elsif r.after_value->>'tipo'='venta' then t='venta_pagos';else t='pedido_venta_pagos';end if;
  select count(*) into paid from business_internal.changed_records(t) x where x.before_value is null and
   (x.after_value->'metadata'->>'movimientoId'=r.record_id or (r.after_value->>'medio_pago'='Nota de crédito' and x.after_value->>'medio'='Nota de crédito' and x.after_value->>'venta_numero'=r.after_value->>'pedido_numero'));
  if paid<>1 then raise exception 'El cobro necesita exactamente un recibo vinculado.' using errcode='42501';end if;
 end loop;
 -- Account deltas must match actual payments, debit applications or authorized compensation.
 for cc in select distinct after_value->>'cliente_id' id from business_internal.changed_records('cuenta_corriente_movimientos') where after_value is not null loop
  if operation in('cheque.manage','transfer.verify') then
   if exists(select 1 from business_internal.changed_records('cuenta_corriente_movimientos') x where x.after_value->>'cliente_id'=cc.id and (x.before_value is not null or x.after_value->>'tipo'<>'venta')) then raise exception 'Solo se vuelve a cargar la deuda del cliente.' using errcode='42501';end if;
   select coalesce(sum((x.after_value->>'monto')::numeric),0) into amount from business_internal.changed_records('cuenta_corriente_movimientos') x where x.before_value is null and x.after_value->>'cliente_id'=cc.id;
   if operation='cheque.manage' then
    select coalesce(sum((c.after_value->>'monto')::numeric),0) into expected_value from business_internal.changed_records('cheques') c
     where c.before_value is not null and c.after_value->>'estado'='rechazado' and c.before_value->>'estado'<>'rechazado' and c.after_value->>'cliente_id'=cc.id;
   else
    select coalesce(sum((x.after_value->>'monto')::numeric),0) into expected_value from business_internal.changed_records('movimientos_caja') x
     where x.before_value->>'acreditacion'='pendiente' and x.after_value->>'acreditacion'='rechazada' and (
      (x.after_value->>'tipo'='cobro_cc' and x.after_value->'metadata'->>'clienteId'=cc.id)
      or (x.after_value->>'tipo'='venta' and exists(select 1 from public.ventas v where v.numero=(x.after_value->>'pedido_numero')::bigint and v.cliente_id=cc.id))
      or (x.after_value->>'tipo'='cobro_pedido' and exists(select 1 from public.pedidos_venta v where v.numero=(x.after_value->>'pedido_venta_numero')::bigint and v.cliente_id=cc.id)));
   end if;
   if amount is distinct from expected_value then raise exception 'La deuda que se vuelve a cargar debe coincidir con el cheque rechazado o la transferencia que no impactó.' using errcode='42501';end if;
   continue;
  end if;
  if operation='account.compensate' then
   if exists(select 1 from business_internal.changed_records('cuenta_corriente_movimientos') x where x.after_value->>'cliente_id'=cc.id and (x.after_value->>'tipo'<>'compensacion' or length(trim(coalesce(x.after_value->>'observacion','')))<3)) then raise exception 'La compensación exige concepto y motivo.' using errcode='22023';end if;
   continue;
  end if;
  select coalesce(sum(case when x.after_value->>'tipo'='venta' then (x.after_value->>'monto')::numeric else -(x.after_value->>'monto')::numeric end),0) into amount from business_internal.changed_records('cuenta_corriente_movimientos') x where x.before_value is null and x.after_value->>'cliente_id'=cc.id;
  select coalesce(sum(case when x.after_value->>'tipo'='cobro_cc' then -(x.after_value->>'monto')::numeric else (x.after_value->>'monto')::numeric end),0) into expected_value
   from business_internal.changed_records('movimientos_caja') x where x.before_value is null and
   (x.after_value->'metadata'->>'clienteId'=cc.id or exists(select 1 from public.ventas v where v.numero=(x.after_value->>'pedido_numero')::bigint and v.cliente_id=cc.id) or exists(select 1 from public.pedidos_venta v where v.numero=(x.after_value->>'pedido_venta_numero')::bigint and v.cliente_id=cc.id))
   and (x.after_value->>'medio_pago' in('Cuenta corriente','Saldo a favor') or x.after_value->>'tipo'='cobro_cc');
  select expected_value-coalesce(sum((n.after_value->>'total')::numeric),0) into expected_value from business_internal.changed_records('notas_credito') n where n.before_value is null and n.after_value->>'cliente_id'=cc.id and n.after_value->'metadata'->>'medioReintegro'='Cuenta corriente';
  if amount is distinct from expected_value then raise exception 'El saldo de cuenta debe tener un cobro, aplicación o devolución de origen.' using errcode='42501';end if;
 end loop;
 -- Check the reverse direction too: no charge-to-account without its debit.
 for r in select * from business_internal.changed_records('movimientos_caja') where before_value is null and after_value->>'medio_pago' in('Cuenta corriente','Saldo a favor') loop
  if not exists(select 1 from business_internal.changed_records('cuenta_corriente_movimientos') x where x.before_value is null and x.after_value->>'tipo'='venta') then raise exception 'El pago de cuenta exige registrar la deuda o consumo del crédito.' using errcode='42501';end if;
 end loop;
 -- Financial metadata is not an escape hatch to manufacture a salary expense.
 for r in select * from business_internal.changed_records('movimientos_manuales') where before_value is null loop
  p=r.after_value;
  if p->>'tipo' not in('ingreso','egreso') or (p->>'monto')::numeric<=0 or length(trim(coalesce(p->>'descripcion','')))<3 then raise exception 'El asiento exige tipo, importe positivo y motivo.' using errcode='22023';end if;
  if p->>'categoria'='Sueldos' and operation not in('payroll.pay','payroll.advance','payroll.advance.void','cash.reverse') then raise exception 'Los sueldos y adelantos se registran desde su operación específica.' using errcode='42501';end if;
 end loop;
 for r in select * from business_internal.changed_records('liquidaciones_sueldo') where before_value is null loop
  p=r.after_value;
  select coalesce(sum((x.after_value->>'monto')::numeric),0) into amount from business_internal.changed_records('movimientos_manuales') x where x.before_value is null and x.after_value->'metadata'->>'sueldoId'=r.record_id and x.after_value->>'tipo'='egreso';
  if amount is distinct from (p->>'neto')::numeric then raise exception 'El sueldo y su egreso deben coincidir.' using errcode='42501';end if;
 end loop;
end $function$
;
update public.roles set acciones=array_append(acciones,'ctaCteLimite') where id in('administrativo','rol_f3ea6005-7991-4849-9bc9-264f48f66416') and not ('ctaCteLimite'=any(acciones));
update public.roles set acciones=array_remove(array_remove(acciones,'ctaCteExceder'),'cajaAjustarRendicion') where 'ctaCteExceder'=any(acciones) or 'cajaAjustarRendicion'=any(acciones);
commit;
