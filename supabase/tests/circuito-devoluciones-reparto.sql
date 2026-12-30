-- 30/12/2026 · Devoluciones y cancelaciones de lo que no se entregó. Corre SOLO contra una base descartable; todo se revierte.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
create or replace function pg_temp.up(variadic rows jsonb[]) returns jsonb language sql as $$select jsonb_build_object('upsert',to_jsonb(rows),'delete','[]'::jsonb)$$;
create or replace function pg_temp.stk() returns numeric language sql as $$select cantidad from public.stock_sucursal where producto_codigo='QA' and sucursal='qa'$$;
create or replace function pg_temp.stock(delta numeric,obs text,mov text) returns jsonb language sql as $$select jsonb_build_object(
 'stock_sucursal',pg_temp.up((select to_jsonb(s)||jsonb_build_object('cantidad',s.cantidad+delta) from public.stock_sucursal s where s.id='["QA","qa"]')),
 'movimientos_stock',pg_temp.up(jsonb_build_object('id',mov,'codigo','QA','tipo',case when delta>0 then 'ingreso' else 'egreso' end,'cantidad',abs(delta),'sucursal','qa','usuario','QA','observacion',obs,'fecha',current_date,'hora','10:00')))$$;
create or replace function pg_temp.venta(num bigint) returns jsonb language sql as $$select to_jsonb(v) from public.ventas v where numero=num$$;
create or replace function pg_temp.pv(num bigint) returns jsonb language sql as $$select to_jsonb(v) from public.pedidos_venta v where numero=num$$;
create or replace function pg_temp.ent(k text) returns jsonb language sql as $$select to_jsonb(e) from public.entregas e where id=k$$;
create or replace function pg_temp.nc(k text,doc jsonb,cant numeric,total numeric,medio text,saldo numeric default 0,pedidos boolean default false) returns jsonb language sql as $$select jsonb_build_object(
 'notas_credito',pg_temp.up(jsonb_build_object('id',k,'numero',k,'pedido_numero',case when not pedidos then (doc->>'numero')::bigint end,'cliente_id',doc->>'cliente_id','sucursal','qa','fecha',current_date,'total',total,
  'metadata',jsonb_strip_nulls(jsonb_build_object('medioReintegro',medio,'motivo','prueba','descuentaSaldo',nullif(saldo,0),'pedidoVentaNumero',case when pedidos then (doc->>'numero')::bigint end)))),
 'nota_credito_items',pg_temp.up(jsonb_build_object('id',format('["%s",0]',k),'notas_credit_id',k,'orden',0,'codigo','QA','cantidad',cant,'precio',100,'metadata',jsonb_build_object('idx',0,'importe',cant*100,'nombre','Artículo ficticio'))))$$;
-- Venta de 5 unidades a $100 ya despachada, con su entrega a domicilio.
create or replace function pg_temp.despachada(num bigint,est text,pagado numeric,contra boolean default true) returns void language plpgsql as $$
begin
 perform pg_temp.logout();perform pg_temp.seed_cc('rx',1000000,num,500,0,'reparto');
 update public.venta_items set cantidad=5,precio=100,orden=0 where venta_numero=num;
 update public.ventas set estado=est,entrega=jsonb_build_object('tipo','envio','direccion','Calle 1','contrarrembolso',contra) where numero=num;
 if pagado>0 then insert into public.venta_pagos(id,venta_numero,orden,medio,monto,recargo,metadata) values(format('[%s,0]',num),num,0,'Efectivo',pagado,0,'{}');end if;
 insert into public.entregas(id,pedido_venta_numero,pedido_numero,cliente_id,sucursal,direccion,fecha_prevista,estado,historial,metadata) values('e'||num,null,num,'rx','qa','Calle 1',current_date,'pendiente','[]','{"tipo":"reparto","despacho":"galpon"}');
 insert into public.entrega_items(id,entrega_id,orden,codigo,nombre,cantidad,precio,costo) values(format('["e%s",0]',num),'e'||num,0,'QA','Artículo ficticio',5,100,50);
end$$;
create or replace function pg_temp.pedido(num bigint,et text,medio text,recibido boolean) returns void language plpgsql as $$
begin
 perform pg_temp.logout();
 insert into public.pedidos_venta(numero,etapa,cliente_id,vendedor,sucursal,sucursal_entrega,subtotal,descuento,total,fecha,entrega,historial,encargo,metadata)
  values(num,et,'rx','QA','qa','qa',500,0,500,current_date,'{"tipo":"envio","direccion":"Calle 1"}','[]',jsonb_build_object('ocIds',jsonb_build_array('oc'||num)),'{}');
 insert into public.pedido_venta_items(id,pedido_numero,orden,codigo,nombre,cantidad,precio,costo) values(format('[%s,0]',num),num,0,'QA','Artículo ficticio',5,100,50);
 insert into public.pedido_venta_pagos(id,pedido_numero,orden,monto,medio,tipo,fecha,metadata) values(format('[%s,0]',num),num,0,500,medio,'total',current_date,'{}');
 insert into public.ordenes_compra(id,numero,proveedor_id,sucursal,fecha,estado,pedido_numero,metadata) values('oc'||num,num,'prx','qa',current_date,case when recibido then 'recibida' else 'enviada' end,num,'{"pedidoCanal":"pedidos"}');
 insert into public.orden_compra_items(id,orden_compra_id,orden,codigo,cantidad,cantidad_recibida,costo_unitario) values(format('["oc%s",0]',num),'oc'||num,0,'QA',5,case when recibido then 5 else 0 end,50);
end$$;
do $t$
declare ch jsonb;e jsonb;
begin
 perform pg_temp.logout();
 insert into public.proveedores(id,nombre) values('prx','Proveedor ficticio');
 insert into public.cajas(id,canal,sucursal,abierta,monto_inicial) values('["pedidos","qa"]','pedidos','qa',true,0) on conflict(id) do update set abierta=true;
 perform pg_temp.despachada(990101,'pagado',500,false);update public.stock_sucursal set cantidad=7 where id='["QA","qa"]';
 -- 1) Devolver lo que no salió baja la entrega; la pantalla vieja, que no la toca, se rechaza.
 ch=pg_temp.nc('NC-1',pg_temp.venta(990101),2,200,'Efectivo')||pg_temp.stock(2,'Devolución NC-1','m1')||jsonb_build_object('caja_movimientos',pg_temp.up(jsonb_build_object('id','cm1','caja_id','["pos","qa"]','orden',50,'tipo','egreso','descripcion','Devolución NC-1','monto',200,'hora','10:00','medio_pago','Efectivo','metadata','{"notaCreditoId":"NC-1"}'::jsonb)));
 perform pg_temp.expect_denied(1,'sale.return',ch,'{}','22023','%Queda por entregar más%','devolución sin tocar la entrega');
 perform pg_temp.expect_ok(1,'sale.return',ch||jsonb_build_object('entregas',pg_temp.up(jsonb_set(pg_temp.ent('e990101'),'{metadata,devuelto}','[2]'))),'{}','devolución parcial');
 if pg_temp.stk()<>9 then raise exception '[1] stock %',pg_temp.stk();end if;
 perform pg_temp.expect_denied(1,'delivery.edit',jsonb_build_object('entregas',pg_temp.up(jsonb_set(pg_temp.ent('e990101'),'{metadata,devuelto}','[0]'))),'{}','42501','%solo baja con una devolución%','borrar lo devuelto');
 perform pg_temp.expect_denied(1,'delivery.edit',jsonb_build_object('entregas',pg_temp.up(pg_temp.ent('e990101')||'{"estado":"cancelado"}')),'{}','42501','%Una entrega se cancela%','cancelar a mano');
 -- El resto se devuelve y la entrega queda cancelada; no se puede cerrar con algo pendiente.
 ch=pg_temp.nc('NC-2',pg_temp.venta(990101),2,200,'Cuenta corriente')||pg_temp.stock(2,'Devolución NC-2','m2')||jsonb_build_object('cuenta_corriente_movimientos',pg_temp.up('{"id":"[\"rx\",50]","cliente_id":"rx","tipo":"pago","monto":200,"comprobante":"NC-2"}'));
 perform pg_temp.expect_denied(1,'sale.return',ch||jsonb_build_object('entregas',pg_temp.up(jsonb_set(pg_temp.ent('e990101'),'{metadata,devuelto}','[4]')||'{"estado":"cancelado"}')),'{}','42501','%no queda nada%','cierra con pendientes');
 perform pg_temp.logout();update public.entregas set estado='en_reparto' where id='e990101';
 perform pg_temp.expect_denied(1,'sale.return',ch||jsonb_build_object('entregas',pg_temp.up(jsonb_set(pg_temp.ent('e990101'),'{metadata,devuelto}','[4]'))),'{}','22023','%en el camión%','en el camión');

 -- 2) Vendido sin stock: lo que faltaba no entra al stock.
 perform pg_temp.despachada(990102,'pagado',500,false);update public.entregas set metadata=metadata||'{"faltantes":{"QA":3}}' where id='e990102';
 e=pg_temp.ent('e990102');e=jsonb_set(jsonb_set(e,'{metadata,devuelto}','[5]'),'{metadata,faltantes}','{"QA":0}')||'{"estado":"cancelado"}';
 ch=pg_temp.nc('NC-3',pg_temp.venta(990102),5,500,'Transferencia')||jsonb_build_object('entregas',pg_temp.up(e));
 perform pg_temp.expect_denied(1,'sale.return',ch||pg_temp.stock(5,'Devolución NC-3','m3'),'{}','42501','%movimientos de stock%','stock inventado');
 perform pg_temp.expect_ok(1,'sale.return',ch||pg_temp.stock(2,'Devolución NC-3','m3'),'{}','devolución con faltante');
 if pg_temp.stk()<>11 or (select estado from public.entregas where id='e990102')<>'cancelado' then raise exception '[2] stock %',pg_temp.stk();end if;

 -- 3) Rechazó todo lo que pagaba al recibir: se cancela la venta, el stock vuelve y no hay plata de por medio.
 perform pg_temp.despachada(990103,'pendiente_pago',0);
 ch=jsonb_build_object('ventas',pg_temp.up(jsonb_set(pg_temp.venta(990103)||'{"estado":"cancelado"}','{metadata,motivoCancelacion}','"no lo quiso"')))||pg_temp.stock(5,'Cancelación','m4');
 perform pg_temp.expect_denied(1,'sale.cancel',ch,'{}','22023','%también se cancela su entrega%','cancelar sin la entrega');
 perform pg_temp.expect_denied(1,'sale.cancel',(ch-'stock_sucursal'-'movimientos_stock')||jsonb_build_object('entregas',pg_temp.up(pg_temp.ent('e990103')||'{"estado":"cancelado"}')),'{}','42501','%movimientos de stock%','cancelar sin devolver stock');
 perform pg_temp.expect_ok(1,'sale.cancel',ch||jsonb_build_object('entregas',pg_temp.up(pg_temp.ent('e990103')||'{"estado":"cancelado"}')),'{}','cancelar lo no entregado');
 if pg_temp.stk()<>16 then raise exception '[3] stock %',pg_temp.stk();end if;
 perform pg_temp.despachada(990104,'pendiente_pago',0);update public.entregas set metadata=metadata||'{"retirado":[3]}',estado='listo_despacho' where id='e990104';
 perform pg_temp.expect_denied(1,'sale.cancel',jsonb_build_object('ventas',pg_temp.up(pg_temp.venta(990104)||'{"estado":"cancelado"}'),'entregas',pg_temp.up(pg_temp.ent('e990104')||'{"estado":"cancelado"}'))||pg_temp.stock(5,'Cancelación','m5'),'{}','22023','%sigue en el depósito%','cancelar con una parte entregada');
 -- 4) Aceptó 3 de 5 sin haber pagado: la devolución achica la deuda, no saca plata de la caja.
 e=jsonb_set(pg_temp.ent('e990104'),'{metadata,devuelto}','[2]')||'{"estado":"entregado"}';
 perform pg_temp.expect_denied(1,'sale.return',pg_temp.nc('NC-4',pg_temp.venta(990104),2,200,'Efectivo')||pg_temp.stock(2,'Dev','m6')||jsonb_build_object('entregas',pg_temp.up(e)),'{}','22023','%primero lo que el cliente todavía debía%','reintegrar lo que no pagó');
 perform pg_temp.expect_ok(1,'sale.return',pg_temp.nc('NC-4',pg_temp.venta(990104),2,200,'Saldo pendiente',200)||pg_temp.stock(2,'Dev','m6')||jsonb_build_object('entregas',pg_temp.up(e),'ventas',pg_temp.up(jsonb_set(pg_temp.venta(990104),'{metadata,saldoDevuelto}','200'))),'{}','devolución contra el saldo');
 if (pg_temp.ent('e990104')->'metadata'->>'aCobrar')::numeric<>300 then raise exception '[4] a cobrar %',pg_temp.ent('e990104')->'metadata'->>'aCobrar';end if;

 -- 5) Parte se retira y parte va en el camión: solo cobra el camión.
 perform pg_temp.despachada(990105,'pendiente_pago',100);
 insert into public.entregas(id,pedido_venta_numero,pedido_numero,cliente_id,sucursal,direccion,fecha_prevista,estado,historial,metadata) values('m990105',null,990105,'rx','qa','Retira',current_date,'listo_despacho','[]','{"tipo":"inmediata","despacho":"mostrador"}');
 perform pg_temp.expect_ok(1,'delivery.edit',jsonb_build_object('entregas',pg_temp.up(pg_temp.ent('e990105')||'{"observaciones":"a"}',pg_temp.ent('m990105')||'{"observaciones":"b"}')),'{}','proyección del cobro');
 if (pg_temp.ent('e990105')->'metadata'->>'aCobrar')::numeric<>400 or (pg_temp.ent('m990105')->'metadata'->>'aCobrar')::numeric<>0 then raise exception '[5]';end if;

 -- 6) Pedido por encargo cancelado: la mercadería recibida vuelve al stock y lo pagado no se devuelve por ningún medio.
 perform pg_temp.pedido(990201,'recibido','Cuenta corriente',true);
 insert into public.entregas(id,pedido_numero,pedido_venta_numero,cliente_id,sucursal,direccion,fecha_prevista,estado,historial,metadata) values('p990201',null,990201,'rx','qa','Calle 1',current_date,'listo_despacho','[]','{"tipo":"pedido"}');
 insert into public.entrega_items(id,entrega_id,orden,codigo,nombre,cantidad,precio,costo) values('["p990201",0]','p990201',0,'QA','Artículo ficticio',5,100,50);
 ch=jsonb_build_object('pedidos_venta',pg_temp.up(pg_temp.pv(990201)||'{"etapa":"cancelado"}'),'entregas',pg_temp.up(pg_temp.ent('p990201')||'{"estado":"cancelado"}'))||pg_temp.stock(5,'Cancelación PV','m7');
 perform pg_temp.expect_denied(1,'order.cancel',ch||jsonb_build_object('cuenta_corriente_movimientos',pg_temp.up('{"id":"[\"rx\",60]","cliente_id":"rx","tipo":"pago","monto":500,"comprobante":"PV-990201"}')),'{}','42501','%lo pagado no se devuelve%','cancelar bajando la deuda');
 perform pg_temp.expect_denied(1,'order.cancel',ch||jsonb_build_object('movimientos_manuales',pg_temp.up('{"id":"mmx","caja":"pedidos","tipo":"egreso","sucursal":"qa","monto":500,"descripcion":"Reintegro por cancelación PV-990201"}')),'{}','42501','%lo pagado no se devuelve%','cancelar devolviendo de la caja');
 perform pg_temp.expect_denied(3,'order.cancel',ch,'{}','42501','%lo cancela Administración%','el vendedor no cancela lo ya pagado');
 perform pg_temp.expect_denied(1,'order.cancel',ch-'stock_sucursal'-'movimientos_stock','{}','42501','%movimientos de stock%','cancelar perdiendo la mercadería');
 perform pg_temp.expect_ok(1,'order.cancel',ch,'{}','cancelar pedido');
 if pg_temp.stk()<>23 then raise exception '[6] stock %',pg_temp.stk();end if;
 -- Lo que llega después de cancelar queda libre en el stock.
 perform pg_temp.pedido(990202,'solicitado','Efectivo',false);update public.pedidos_venta set etapa='cancelado' where numero=990202;
 perform pg_temp.expect_ok(1,'purchase.receive',jsonb_build_object('orden_compra_items',pg_temp.up((select to_jsonb(i)||'{"cantidad_recibida":5}' from public.orden_compra_items i where orden_compra_id='oc990202')),'ordenes_compra',pg_temp.up((select to_jsonb(o)||'{"estado":"recibida"}' from public.ordenes_compra o where id='oc990202')))||pg_temp.stock(5,'Recepción','m8'),'{}','recepción de un pedido cancelado');

 -- 6b) El corralón no consiguió el producto: única devolución, completa, del Dueño o el Administrador general y con lo que pasó.
 perform pg_temp.pedido(990205,'solicitado','Efectivo',false);perform pg_temp.pedido(990206,'recibido','Efectivo',true);
 e='{"id":"mm205","caja":"pedidos","tipo":"egreso","sucursal":"qa","monto":500,"descripcion":"Reintegro por cancelación PV-990205"}';
 ch=jsonb_build_object('pedidos_venta',pg_temp.up(jsonb_set(pg_temp.pv(990205)||'{"etapa":"cancelado"}','{metadata,cancelacion}','{"motivo":"no_conseguido","detalle":"No se fabrica más"}')));
 perform pg_temp.expect_denied(1,'order.cancel',ch,'{}','22023','%reintegro exacto%','no conseguido sin devolver');
 perform pg_temp.expect_denied(1,'order.cancel',ch||jsonb_build_object('movimientos_manuales',pg_temp.up(e||'{"monto":300}')),'{}','22023','%reintegro exacto%','devolver una parte');
 perform pg_temp.expect_denied(1,'order.cancel',jsonb_build_object('movimientos_manuales',pg_temp.up(e),'pedidos_venta',pg_temp.up(jsonb_set(pg_temp.pv(990205)||'{"etapa":"cancelado"}','{metadata,cancelacion}','{"motivo":"no_conseguido","detalle":" "}'))),'{}','22023','%qué pasó%','sin motivo escrito');
 perform pg_temp.expect_denied(1,'order.cancel',jsonb_build_object('movimientos_manuales',pg_temp.up(e),'pedidos_venta',pg_temp.up(jsonb_set(pg_temp.pv(990205)||'{"etapa":"cancelado"}','{metadata,cancelacion}','{"motivo":"otro","detalle":"porque sí"}'))),'{}','22023','%qué pasó%','otro motivo');
 perform pg_temp.expect_denied(3,'order.cancel',ch||jsonb_build_object('movimientos_manuales',pg_temp.up(e)),'{}','42501','%','el vendedor no devuelve');
 perform pg_temp.expect_denied(1,'order.cancel',jsonb_build_object('movimientos_manuales',pg_temp.up(e||'{"id":"mm206","descripcion":"Reintegro por cancelación PV-990206"}'),'pedidos_venta',pg_temp.up(jsonb_set(pg_temp.pv(990206)||'{"etapa":"cancelado"}','{metadata,cancelacion}','{"motivo":"no_conseguido","detalle":"No se fabrica más"}'))),'{}','22023','%ya llegó%','devolver algo que ya llegó');
 perform pg_temp.expect_ok(1,'order.cancel',ch||jsonb_build_object('movimientos_manuales',pg_temp.up(e),'caja_movimientos',pg_temp.up('{"id":"cm205","caja_id":"[\"pedidos\",\"qa\"]","orden":70,"tipo":"egreso","descripcion":"Reintegro por cancelación PV-990205 (total)","monto":500,"hora":"10:00","medio_pago":"Efectivo","metadata":{"manualId":"mm205","parte":0}}')),'{}','no conseguido con devolución completa');

 -- 7) Pedido entregado: admite devolución, desde la caja de pedidos.
 perform pg_temp.pedido(990203,'entregado','Efectivo',true);
 ch=pg_temp.nc('NC-5',pg_temp.pv(990203),2,200,'Efectivo',0,true)||pg_temp.stock(2,'Devolución NC-5','m9');
 e='{"id":"cm9","caja_id":"[\"pos\",\"qa\"]","orden":60,"tipo":"egreso","descripcion":"Devolución NC-5","monto":200,"hora":"10:00","medio_pago":"Efectivo","metadata":{"notaCreditoId":"NC-5"}}';
 perform pg_temp.expect_denied(1,'sale.return',ch||jsonb_build_object('caja_movimientos',pg_temp.up(e)),'{}','42501','%otra caja%','reintegro de otra caja');
 perform pg_temp.expect_ok(1,'sale.return',ch||jsonb_build_object('caja_movimientos',pg_temp.up(e||'{"caja_id":"[\"pedidos\",\"qa\"]"}')),'{}','devolución de un pedido');
 perform pg_temp.expect_denied(1,'sale.return',pg_temp.nc('NC-6',pg_temp.pv(990203),4,400,'Transferencia',0,true)||pg_temp.stock(4,'x','m10'),'{}','22023','%más de lo vendido%','devolver de más');
 perform pg_temp.pedido(990204,'recibido','Efectivo',true);
 perform pg_temp.expect_denied(1,'sale.return',pg_temp.nc('NC-7',pg_temp.pv(990204),1,100,'Transferencia',0,true)||pg_temp.stock(1,'x','m11'),'{}','22023','%se cancela, no se devuelve%','devolver sin entregar');

 -- 8) La hoja cerrada no se reescribe.
 perform pg_temp.logout();
 insert into public.hojas_reparto(id,numero,fecha,sucursal,metadata) values('hr1',9001,current_date,'qa','{}');
 perform pg_temp.expect_ok(1,'delivery.edit',jsonb_build_object('hojas_reparto',pg_temp.up((select jsonb_set(to_jsonb(h),'{metadata,cierre}','{"trajo":100}') from public.hojas_reparto h where id='hr1'))),'{}','cerrar hoja');
 perform pg_temp.expect_denied(1,'delivery.edit',jsonb_build_object('hojas_reparto',pg_temp.up((select jsonb_set(to_jsonb(h),'{metadata,cierre}','{"trajo":1}') from public.hojas_reparto h where id='hr1'))),'{}','42501','%ya está cerrada%','reabrir hoja');
 -- El cheque en cartera solo pasa a anulado (devuelto al cliente) dentro de una cancelación; la validación exige que sea por producto no conseguido.
 perform pg_temp.logout();
 insert into public.cheques(id,tipo,numero,banco,monto,estado,sucursal,historial,metadata) values('chx','tercero','1','QA',10,'en_cartera','qa','[]','{}');
 begin
  perform set_config('peuser.operation','cheque.edit',true);update public.cheques set estado='anulado' where id='chx';raise exception 'fuera de la cancelación no se anula' using errcode='XX000';
 exception when raise_exception then if sqlerrm not like 'El cheque no puede pasar%' then raise;end if;end;
 perform set_config('peuser.operation','',true);
end $t$;
rollback;
