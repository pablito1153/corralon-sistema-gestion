-- ROLLBACK de las migraciones 20261202120000 a 20261202160000 (paquete P1/P2/P3/P4). Conserva datos de negocio.
-- Restaura las funciones previas (definiciones de producción al 02/12/2026) y quita lo agregado. NO toca ventas, cierres ni movimientos.
-- Si ya hay ofertas, combos con tope o números de cuenta cargados, se pierden SOLO esas columnas/tablas nuevas.
begin;
drop trigger if exists zona_activa_check on public.clientes;drop trigger if exists zona_activa_check on public.entregas;drop trigger if exists zona_activa_check on public.obras;drop trigger if exists zona_activa_check on public.hojas_reparto;drop function if exists business_internal.zona_activa_check();alter table public.zonas_entrega drop column if exists activa;
drop function if exists business_internal.check_below_cost(text,bigint,numeric);drop function if exists business_internal.oferta_precio(text,numeric,text,date);
CREATE OR REPLACE FUNCTION business_internal.canonical_line(line jsonb, channel text, quote_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p public.productos;c public.combos;price numeric;cost_value numeric;tier numeric;parts jsonb;qty numeric=(line->>'cantidad')::numeric;combo_id text;frozen jsonb;
begin
 if not business_internal.finite_amount(qty) or qty<=0 then raise exception 'Cantidad inválida.' using errcode='22023';end if;
 if coalesce((line->>'es_combo')::boolean,(line->'metadata'->>'esCombo')::boolean,false) then
  combo_id=coalesce(nullif(line->>'codigo',''),line->'metadata'->>'comboId');
  select * into c from public.combos where id=combo_id;
  if c.id is null then raise exception 'Combo inválido o inactivo.' using errcode='22023';end if;
  price=case when channel='pedidos' then coalesce(c.precio_pedidos,c.precio) else c.precio end;
  select coalesce(sum(x.cantidad*pr.costo),0),jsonb_agg(jsonb_build_object('codigo',x.codigo,'cantidad',x.cantidad) order by x.orden) into cost_value,parts
  from public.combo_componentes x join public.productos pr on pr.codigo=x.codigo where x.combo_id=c.id;
  if parts is null then raise exception 'El combo no tiene componentes.' using errcode='22023';end if;
  line=jsonb_set(line,'{metadata}',coalesce(line->'metadata','{}')||jsonb_build_object('comboId',c.id,'componentes',parts,'esCombo',true));
  if line?'componentes' then line=jsonb_set(line,'{componentes}',parts);end if;
 else
  select * into p from public.productos where codigo=line->>'codigo' and estado='activo';
  if p.codigo is null then raise exception 'El artículo no está activo.' using errcode='22023';end if;
  price=business_internal.product_price(p,channel);cost_value=p.costo;
  if coalesce((select descuentos_activos from public.configuracion_empresa where id='empresa'),false) then
   select round((p.costo*(1+t.margen_pct/100))/10)*10 into tier from public.descuentos_cantidad t where qty>=t.desde order by desde desc limit 1;
   if tier is not null then price=least(price,tier);end if;
  end if;
 end if;
 frozen=business_internal.quote_line(quote_id,channel,line->>'codigo',combo_id);
 if frozen is not null then
  price=(frozen->>'precio')::numeric;cost_value=coalesce((frozen->>'costo')::numeric,(frozen->'metadata'->>'costo')::numeric,cost_value);
  if combo_id is not null then parts=coalesce(frozen->'componentes',frozen->'metadata'->'componentes',parts);line=jsonb_set(line,'{metadata}',line->'metadata'||jsonb_build_object('componentes',parts));if line?'componentes' then line=jsonb_set(line,'{componentes}',parts);end if;end if;
 end if;
 if not business_internal.finite_amount(price) or not business_internal.finite_amount(cost_value) then raise exception 'Precio o costo inválido.' using errcode='22023';end if;
 -- Users without a price projection submit zero; the server supplies the real price.
 if public.business_can('verPrecios') and (line->>'precio')::numeric is distinct from price then raise exception 'El precio no coincide con la lista o presupuesto autorizado.' using errcode='42501';end if;
 line=jsonb_set(line,'{precio}',to_jsonb(price));
 line=jsonb_set(line,'{metadata}',coalesce(line->'metadata','{}')||jsonb_build_object('costo',cost_value));
 if line?'costo' then line=jsonb_set(line,'{costo}',to_jsonb(cost_value));end if;
 return line;
end $function$
;
CREATE OR REPLACE FUNCTION business_internal.normalize_sales(changes jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare row_value record;value jsonb;old_value jsonb;line jsonb;canonical jsonb;sub numeric;discount_value numeric;shipping numeric;pct numeric;quote_id text;op text=business_internal.current_operation();
begin
 -- Never run current price lists over an existing charged document.
 for row_value in select distinct n from(
  select (v->>'numero')::bigint n from jsonb_array_elements(coalesce(changes->'ventas'->'upsert','[]')) v
  union select (v->>'venta_numero')::bigint from jsonb_array_elements(coalesce(changes->'venta_items'->'upsert','[]')) v
 ) x where n is not null loop
  select to_jsonb(v) into value from public.ventas v where numero=row_value.n;
  old_value=business_internal.operation_before('ventas',row_value.n::text);
  if old_value is not null and (old_value->>'estado' in('pagado','pendiente_pago') or op in('sale.collect','sale.return','sale.cancel')) then continue;end if;
  quote_id=value->'metadata'->>'presupuestoNumero';
  if quote_id is null then select numero into quote_id from public.presupuestos where pedido_numero=row_value.n limit 1;end if;
  if quote_id is not null then
   if not exists(select 1 from public.presupuestos q where q.numero=quote_id and q.pedido_numero=row_value.n and q.estado='convertido' and q.cliente_id=value->>'cliente_id' and q.sucursal=value->>'sucursal' and business_internal.operation_before('presupuestos',q.numero)->>'estado'='vigente') then raise exception 'La venta debe convertir un presupuesto vigente de su cliente en la misma operación.' using errcode='42501';end if;
   update public.ventas set vendedor_id=coalesce((business_internal.operation_before('presupuestos',quote_id)->>'created_by')::uuid,(business_internal.operation_before('presupuestos',quote_id)->'metadata'->>'vendedorId')::uuid),vendedor=business_internal.operation_before('presupuestos',quote_id)->'metadata'->>'vendedor' where numero=row_value.n;
  end if;
  for line in select to_jsonb(i) from public.venta_items i where venta_numero=row_value.n loop
   canonical=business_internal.canonical_line(line,'pos',quote_id);
   update public.venta_items set precio=(canonical->>'precio')::numeric,costo=(canonical->>'costo')::numeric,metadata=canonical->'metadata',componentes=canonical->'componentes' where id=line->>'id';
  end loop;
  select round(coalesce(sum(cantidad*precio),0)) into sub from public.venta_items where venta_numero=row_value.n;
  pct=coalesce((value->>'descuento_pct')::numeric,0);
  if quote_id is not null then
   pct=coalesce((business_internal.operation_before('presupuestos',quote_id)->'metadata'->>'descuentoPct')::numeric,0);
   update public.ventas set descuento_pct=pct where numero=row_value.n;
  end if;
  if pct<0 or pct>100 or not business_internal.finite_amount(pct) or (pct<>0 and quote_id is null and not public.business_can('descuentoManual')) then raise exception 'Descuento no autorizado.' using errcode='42501';end if;
  discount_value=round(sub*pct/100);shipping=coalesce((value->'entrega'->>'costoEnvio')::numeric,0);
  if not business_internal.finite_amount(shipping) then raise exception 'Flete inválido.' using errcode='22023';end if;
  update public.ventas set subtotal=sub,descuento=discount_value,total=sub-discount_value+shipping where numero=row_value.n;
 end loop;
 for row_value in select distinct n from(
  select (v->>'numero')::bigint n from jsonb_array_elements(coalesce(changes->'pedidos_venta'->'upsert','[]')) v
  union select (v->>'pedido_numero')::bigint from jsonb_array_elements(coalesce(changes->'pedido_venta_items'->'upsert','[]')) v
 ) x where n is not null loop
  select to_jsonb(v) into value from public.pedidos_venta v where numero=row_value.n;
  old_value=business_internal.operation_before('pedidos_venta',row_value.n::text);
  if op='order.cancel' or (old_value is not null and old_value->>'etapa' not in('presupuesto','rechazado')) then continue;end if;
  -- Confirming preserves the server-authorized quote; editing/renewing gets server list values.
  if op<>'order.confirm' or old_value is null then
   for line in select to_jsonb(i) from public.pedido_venta_items i where pedido_numero=row_value.n loop
    canonical=business_internal.canonical_line(line,'pedidos',case when old_value is not null and coalesce((old_value->'metadata'->'validezPrecio'->>'venceEn')::timestamptz,'-infinity')>clock_timestamp() then row_value.n::text else null end);
    update public.pedido_venta_items set precio=(canonical->>'precio')::numeric,costo=(canonical->>'costo')::numeric,metadata=canonical->'metadata' where id=line->>'id';
   end loop;
  end if;
  select round(coalesce(sum(cantidad*precio),0)) into sub from public.pedido_venta_items where pedido_numero=row_value.n;
  pct=coalesce((value->>'descuento_pct')::numeric,0);
  if pct<0 or pct>100 or not business_internal.finite_amount(pct) or (pct<>0 and not public.business_can('descuentoManual') and op<>'order.confirm') then raise exception 'Descuento no autorizado.' using errcode='42501';end if;
  discount_value=round(sub*pct/100);
  shipping=case value->'flete'->>'modo' when 'proporcional' then round((sub-discount_value)*coalesce((value->'flete'->>'pct')::numeric,0)/100) when 'fijo' then round(coalesce((value->'flete'->>'monto')::numeric,0)) else 0 end;
  if coalesce((value->'flete'->>'rural')::boolean,false) then shipping=shipping+round(coalesce((value->'flete'->>'km')::numeric,0)*coalesce((select (flete->>'precioKmRural')::numeric from public.configuracion_empresa where id='empresa'),0));end if;
  if not business_internal.finite_amount(shipping) then raise exception 'Flete inválido.' using errcode='22023';end if;
  update public.pedidos_venta set subtotal=sub,descuento=discount_value,flete_monto=shipping,total=sub-discount_value+shipping where numero=row_value.n;
 end loop;
 -- Budgets also establish prices: they cannot be a bypass to zero-price sales.
 if business_internal.current_operation()='sale.quote' then
  for row_value in select distinct n from(
   select v->>'numero' n from jsonb_array_elements(coalesce(changes->'presupuestos'->'upsert','[]')) v
   union select v->>'presupuesto_id' from jsonb_array_elements(coalesce(changes->'presupuesto_items'->'upsert','[]')) v
  ) x where n is not null loop
   old_value=business_internal.operation_before('presupuestos',row_value.n);
   select to_jsonb(q) into value from public.presupuestos q where numero=row_value.n;
   if value->>'estado'<>'vigente' then continue;end if;
   for line in select to_jsonb(i) from public.presupuesto_items i where presupuesto_id=row_value.n loop
    canonical=business_internal.canonical_line(line,'pos',case when old_value is null then null else row_value.n end);
    update public.presupuesto_items set precio=(canonical->>'precio')::numeric,metadata=canonical->'metadata' where id=line->>'id';
   end loop;

   pct=coalesce((value->'metadata'->>'descuentoPct')::numeric,0);
   if not business_internal.finite_amount(pct) or pct>100 or (pct<>0 and not public.business_can('descuentoManual') and pct is distinct from (old_value->'metadata'->>'descuentoPct')::numeric) then raise exception 'Descuento de presupuesto no autorizado.' using errcode='42501';end if;
   select round(coalesce(sum(cantidad*precio),0)) into sub from public.presupuesto_items where presupuesto_id=row_value.n;
   update public.presupuestos set metadata=metadata||jsonb_build_object('descuentoPct',pct,'descuento',round(sub*pct/100)) where numero=row_value.n;

   if old_value is null then
    update public.presupuestos set fecha=(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date,
     metadata=metadata||jsonb_build_object('validezPrecio',jsonb_build_object('emitidoEn',clock_timestamp(),'venceEn',clock_timestamp()+interval '24 hours'))
     where numero=row_value.n;
   end if;
  end loop;
 end if;
end $function$
;
CREATE OR REPLACE FUNCTION business_internal.operation_table_allowed(operation text, model_table text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select operation='product.rename' or (model_table='notificaciones' and operation<>'') or coalesce(('{"data.edit":["sucursales","roles","categorias","unidades","zonas_entrega","listas_precios","descuentos_cantidad","configuracion_empresa","clientes","proveedores","obras","productos","producto_proveedores","combos","combo_componentes","historial_precios","notificaciones","stock_sucursal"],"sale.prepare":["ventas","venta_items","presupuestos"],"sale.quote":["presupuestos","presupuesto_items"],"sale.collect":["ventas","venta_items","venta_pagos","movimientos_caja","cuenta_corriente_movimientos","cheques","cajas","caja_movimientos","stock_sucursal","movimientos_stock","acopios","acopio_materiales","acopio_pagos","entregas","entrega_items","ordenes_compra","orden_compra_items","movimientos_proveedor"],"sale.cancel":["ventas"],"sale.return":["ventas","venta_items","notas_credito","nota_credito_items","stock_sucursal","movimientos_stock","acopios","acopio_materiales","cuenta_corriente_movimientos","caja_movimientos"],"order.prepare":["pedidos_venta","pedido_venta_items"],"order.confirm":["pedidos_venta","pedido_venta_items","pedido_venta_pagos","movimientos_caja","cuenta_corriente_movimientos","caja_movimientos","cheques","stock_sucursal","movimientos_stock","acopios","acopio_materiales","entregas","entrega_items","ordenes_compra","orden_compra_items","movimientos_proveedor"],"order.collect":["pedidos_venta","pedido_venta_pagos","movimientos_caja","cuenta_corriente_movimientos","caja_movimientos","cheques","entregas","acopios","acopio_pagos","ordenes_compra","orden_compra_items","movimientos_proveedor","stock_sucursal","movimientos_stock"],"order.cancel":["pedidos_venta","ordenes_compra","movimientos_proveedor","movimientos_manuales","caja_movimientos"],"order.progress":["pedidos_venta","entregas","entrega_items"],"order.acopio":["pedidos_venta","acopios","acopio_materiales","stock_sucursal","movimientos_stock"],"acopio.retire":["acopios","acopio_materiales","stock_sucursal","movimientos_stock","entregas","entrega_items"],"acopio.collect":["acopios","acopio_pagos","movimientos_caja","cuenta_corriente_movimientos","caja_movimientos","cheques"],"stock.adjust":["stock_sucursal","movimientos_stock"],"stock.transfer":["stock_sucursal","movimientos_stock"],"stock.exchange":["intercambios_stock","stock_sucursal","movimientos_stock"],"purchase.edit":["ordenes_compra","orden_compra_items","movimientos_proveedor","pedidos_venta","ventas"],"purchase.receive":["ordenes_compra","orden_compra_items","stock_sucursal","movimientos_stock","movimientos_proveedor","pedidos_venta","ventas"],"provider.record":["movimientos_proveedor","ordenes_compra"],"provider.pay":["movimientos_proveedor","movimientos_manuales","caja_movimientos","cheques"],"account.collect":["cuenta_corriente_movimientos","movimientos_caja","caja_movimientos","cheques"],"account.compensate":["cuenta_corriente_movimientos"],"cash.open":["cajas","caja_movimientos"],"cash.entry":["movimientos_manuales","caja_movimientos"],"cash.close":["cajas","caja_movimientos","cierres_caja"],"cash.approve":["cierres_caja"],"cash.reverse":["movimientos_manuales","caja_movimientos"],"cash.adjust":["cierres_caja"],"transfer.resolve":["movimientos_caja","cuenta_corriente_movimientos"],"transfer.verify":["cierres_caja","movimientos_caja","cuenta_corriente_movimientos","venta_pagos","pedido_venta_pagos","acopio_pagos","caja_movimientos","entregas"],"attendance.clock":["asistencias"],"attendance.correct":["asistencias"],"employee.manage":["empleados"],"payroll.advance.void":["adelantos_sueldo","movimientos_manuales","caja_movimientos"],"provider.void_payment":["movimientos_proveedor","cheques"],"payroll.advance":["adelantos_sueldo","movimientos_manuales","caja_movimientos"],"payroll.pay":["liquidaciones_sueldo","adelantos_sueldo","movimientos_manuales","caja_movimientos"],"transport.edit":["fletes","trabajos_transporte","viajes_proveedor","adelantos_chofer","movimientos_transporte","vehiculos","movimientos_manuales","caja_movimientos"],"transport.settle":["pagos_chofer","fletes","trabajos_transporte","viajes_proveedor","adelantos_chofer","movimientos_manuales","caja_movimientos"],"cheque.manage":["cheques","cuenta_corriente_movimientos"],"branch.manage":["sucursales","cajas","stock_sucursal"],"delivery.stock":["entregas","stock_sucursal","movimientos_stock"],"delivery.edit":["entregas","entrega_items","hojas_reparto","hoja_reparto_entregas","pedidos_venta","vehiculos"]}'::jsonb->operation)?model_table,false)
$function$
;
CREATE OR REPLACE FUNCTION business_internal.product_price(product productos, channel text)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select coalesce(nullif((l.overrides->>(product).codigo)::numeric,0),round(((product).costo*(1+coalesce(l.margen_pct,0)/100))/10)*10) from public.listas_precios l where l.id=channel;
$function$
;
drop table if exists public.ofertas;alter table public.combos drop column if exists archivado,drop column if exists tope_unidades,drop column if exists vigente_desde,drop column if exists vigente_hasta;alter table public.productos drop column if exists margen_pct;
delete from business_internal.models where table_name='ofertas';update business_internal.models set definition=definition #- '{columns,margenPct}' where table_name='productos';update business_internal.models set definition=definition #- '{columns,archivado}' #- '{columns,topeUnidades}' #- '{columns,vigenteDesde}' #- '{columns,vigenteHasta}' where table_name='combos';update business_internal.models set definition=definition #- '{columns,activa}' where table_name='zonas_entrega';update business_internal.models set definition=definition #- '{columns,usuarioId}' where table_name='empleados';update business_internal.models set definition=definition #- '{columns,numero}' where table_name='cuenta_corriente_movimientos';
drop function if exists public.business_archive_user(uuid,text,boolean);drop index if exists public.empleados_usuario_id_uidx;alter table public.empleados drop column if exists usuario_id;
drop trigger if exists cc_asignar_numero on public.cuenta_corriente_movimientos;drop function if exists business_internal.cc_asignar_numero();drop index if exists public.cuenta_corriente_movimientos_cliente_numero_uidx;alter table public.cuenta_corriente_movimientos drop column if exists numero;
commit;
