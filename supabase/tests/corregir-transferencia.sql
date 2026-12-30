-- 24/12/2026 · Transferencias mal cargadas: anular o cambiar el medio. Corre SOLO contra una base descartable; todo se revierte.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
create or replace function pg_temp.fix(who integer,p jsonb,expected_state text default null,message_like text default null,label text default '',req uuid default gen_random_uuid()) returns jsonb language plpgsql as $$
declare r jsonb;before_rev bigint=pg_temp.rev();
begin
 perform pg_temp.login(who);
 begin r=public.correct_transfer(p,req);
 exception when others then
  if expected_state is null then raise exception '[%] se esperaba aceptación pero llegó % «%»',label,sqlstate,sqlerrm;end if;
  if sqlstate<>expected_state or sqlerrm not like message_like then raise exception '[%] se esperaba % «%» pero llegó % «%»',label,expected_state,message_like,sqlstate,sqlerrm;end if;
  if pg_temp.rev()<>before_rev or coalesce(current_setting('peuser.transfer_correct',true),'')='on' then raise exception '[%] el rechazo dejó rastros',label;end if;
  perform pg_temp.logout();return null;
 end;
 perform pg_temp.logout();
 if expected_state is not null then raise exception '[%] fue ACEPTADA y debía rechazarse',label;end if;
 return r;
end$$;
create or replace function pg_temp.pedir(mov text,resultado text,extra jsonb default '{}') returns jsonb language sql as $$
 select jsonb_build_object('movimientoId',mov,'resultado',resultado,'monto',1000,'medioActual','Transferencia','motivo','Se cargó dos veces por error')||extra$$;
-- Venta cobrada con una transferencia de $ 1000 (más otro pago, opcional), en un turno abierto o ya cerrado.
create or replace function pg_temp.sold(n bigint,client text default 'ct',cierre text default null,otro numeric default 0,acred text default 'pendiente') returns void language plpgsql as $$
begin
 perform pg_temp.logout();
 insert into public.ventas(numero,cliente_id,sucursal,vendedor,estado,condicion,modalidad,subtotal,total,descuento,descuento_pct,fecha,fecha_cobro,hora,entrega,medio_pago) values(n,client,'qa','QA','pagado','contado','retiro',1000+otro,1000+otro,0,0,current_date-1,current_date-1,'10:00','{"tipo":"retiro"}','Transferencia');
 insert into public.venta_items(id,venta_numero,orden,codigo,nombre,cantidad,precio,costo,es_combo,componentes,metadata) values(format('[%s,0]',n),n,0,'QA','Artículo ficticio',1,1000+otro,10,false,'[]','{"despacho":"galpon","ventaStock":true}');
 insert into public.movimientos_caja(id,pedido_numero,pedido_venta_numero,tipo,canal,sucursal,medio_pago,monto,fecha,hora,usuario,acreditacion,referencia,recargo,metadata) values('mc_ct_'||n,n,null,'venta','pos','qa','Transferencia',1000,current_date-1,'10:05','Cajera',acred,'op-1',0,'{"ordenante":"Quien Paga"}');
 insert into public.venta_pagos(id,venta_numero,orden,medio,monto,recargo,metadata) values(format('[%s,0]',n),n,0,'Transferencia',1000,0,jsonb_build_object('movimientoId','mc_ct_'||n,'recibo',1,'ordenante','Quien Paga'));
 if otro>0 then
  insert into public.movimientos_caja(id,pedido_numero,pedido_venta_numero,tipo,canal,sucursal,medio_pago,monto,fecha,hora,usuario,recargo) values('mc_ct2_'||n,n,null,'venta','pos','qa','Efectivo',otro,current_date-1,'10:05','Cajera',0);
  insert into public.venta_pagos(id,venta_numero,orden,medio,monto,recargo,metadata) values(format('[%s,1]',n),n,1,'Efectivo',otro,0,jsonb_build_object('movimientoId','mc_ct2_'||n,'recibo',1));
 end if;
 insert into public.entregas(id,pedido_numero,pedido_venta_numero,cliente_id,sucursal,direccion,fecha_prevista,estado,historial,metadata) values('ent_ct_'||n,n,null,client,'qa','Retira en galpón',current_date,'entregado','[]','{"tipo":"inmediata","despacho":"galpon","cobrado":true}');
 if cierre is null then
  insert into public.caja_movimientos(id,caja_id,orden,tipo,descripcion,monto,hora,medio_pago,usuario,metadata) values(format('["[\"pos\",\"qa\"]",%s]',(select count(*) from public.caja_movimientos where caja_id='["pos","qa"]')),'["pos","qa"]',(select count(*) from public.caja_movimientos where caja_id='["pos","qa"]'),'venta','Venta pedido #'||n,1000,'10:05','Transferencia','Cajera',jsonb_build_object('movimientoId','mc_ct_'||n,'acreditacion','pendiente','ordenante','Quien Paga'));
 else
  insert into public.cierres_caja(id,canal,sucursal,fecha,usuario,monto_inicial,esperado,contado,diferencia,estado,metadata) values(cierre,'pos','qa',current_date-1,'Cajera',0,500,500,0,'controlado',
   jsonb_build_object('detalleCierre',jsonb_build_object('version',1,'rows',jsonb_build_array(jsonb_build_object('source','cobro','sourceId','mc_ct_'||n,'medio','Transferencia','base',1000,'estado','A acreditar')))));
 end if;
end$$;
do $t$
declare r jsonb;v public.ventas;m public.movimientos_caja;e jsonb;req uuid=gen_random_uuid();x record;cm public.caja_movimientos;ch jsonb;stock numeric;idx integer;
begin
 perform pg_temp.logout();
 insert into public.clientes(id,nombre,limite_credito) values('ct','Cliente transferencia',0);
 insert into public.clientes(id,nombre) values('consumidor-final','Consumidor final') on conflict(id) do nothing;
 insert into public.cajas(id,canal,sucursal,abierta,monto_inicial) values('["pos","qa"]','pos','qa',true,0) on conflict(id) do update set abierta=true;
 select cantidad into stock from public.stock_sucursal where producto_codigo='QA' and sucursal='qa';

 -- 1) Cargada por error, turno abierto: queda en cero, sin deuda, y la venta espera el pago. No se borra nada.
 perform pg_temp.sold(990001);
 perform pg_temp.fix(3,pg_temp.pedir('mc_ct_990001','anulada'),'42501','Solo el Dueño%','un vendedor');
 perform pg_temp.fix(1,pg_temp.pedir('mc_ct_990001','anulada','{"motivo":"corto"}'),'22023','%motivo%','sin motivo');
 perform pg_temp.fix(1,pg_temp.pedir('mc_ct_990001','deuda'),'22023','Elegí qué pasó%','resultado inválido');
 perform pg_temp.fix(1,pg_temp.pedir('mc_ct_990001','anulada','{"monto":5}'),'PT409','%cambió%','desactualizada');
 perform pg_temp.expect_denied(1,'transfer.correct','{}','{}','42501','%no permite la operación%','por la puerta común');perform pg_temp.logout();
 r=pg_temp.fix(1,pg_temp.pedir('mc_ct_990001','anulada'),null,null,'anular',req);
 if (r->>'pendiente')::numeric<>1000 or pg_temp.fix(1,pg_temp.pedir('mc_ct_990001','anulada'),null,null,'repetida',req) is distinct from r then raise exception '[idempotencia] %',r;end if;
 perform pg_temp.fix(1,pg_temp.pedir('mc_ct_990001','anulada'),'PT409','%cambió%','dos veces');
 select * into v from public.ventas where numero=990001;select * into m from public.movimientos_caja where id='mc_ct_990001';select * into cm from public.caja_movimientos where metadata->>'movimientoId'=m.id;
 if m.monto<>0 or m.acreditacion<>'anulada' or (m.metadata#>>'{anulada,monto}')::numeric<>1000 or m.metadata#>>'{anulada,motivo}'<>'Se cargó dos veces por error' or m.metadata#>>'{anulada,usuario}' is null then raise exception '[cobro] %',to_jsonb(m);end if;
 if v.estado<>'pendiente_pago' or v.medio_pago<>'Sin cobro' or v.fecha_cobro is not null or v.metadata->>'fechaDespacho'<>to_char(current_date-1,'DD/MM/YYYY') or v.metadata#>>'{correcciones,0,transferencia}'<>'anulada' then raise exception '[venta] %',to_jsonb(v);end if;
 if cm.monto<>0 or cm.metadata->>'acreditacion'<>'anulada' or cm.descripcion not like '%ANULADA' then raise exception '[turno] %',to_jsonb(cm);end if;
 if exists(select 1 from public.cuenta_corriente_movimientos where cliente_id='ct') or (select cantidad from public.stock_sucursal where producto_codigo='QA' and sucursal='qa') is distinct from stock then raise exception '[sin deuda ni stock]';end if;
 if not exists(select 1 from public.venta_pagos where id='[990001,0]' and monto=0 and (metadata#>>'{anulado,monto}')::numeric=1000) or (select metadata->>'cobrado' from public.entregas where id='ent_ct_990001')<>'false' then raise exception '[recibo y entrega]';end if;

 -- 2) Esa venta se vuelve a cobrar por el camino normal, sin volver a descontar stock.
 select count(*) into idx from public.caja_movimientos where caja_id='["pos","qa"]';
 ch=jsonb_build_object('ventas',jsonb_build_object('upsert',jsonb_build_array(to_jsonb(v)||jsonb_build_object('estado','pagado','medio_pago','Efectivo','fecha_cobro',current_date,'cobrado_por','QA')),'delete','[]'::jsonb),
  'venta_pagos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','[990001,1]','venta_numero',990001,'orden',1,'medio','Efectivo','monto',1000,'recargo',0,'metadata','{"movimientoId":"mc_ct_nuevo","recibo":2}'::jsonb)),'delete','[]'::jsonb),
  'movimientos_caja',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','mc_ct_nuevo','pedido_numero',990001,'tipo','venta','canal','pos','sucursal','qa','medio_pago','Efectivo','monto',1000,'fecha',current_date,'hora','10:00','usuario','QA','recargo',0,'metadata','{}'::jsonb)),'delete','[]'::jsonb),
  'caja_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',format('["[\"pos\",\"qa\"]",%s]',idx),'caja_id','["pos","qa"]','orden',idx,'tipo','venta','descripcion','Venta pedido #990001 (Efectivo)','monto',1000,'hora','10:00','medio_pago','Efectivo','usuario','QA','metadata','{"movimientoId":"mc_ct_nuevo"}'::jsonb)),'delete','[]'::jsonb));
 perform pg_temp.expect_ok(1,'sale.collect',ch,'{}','volver a cobrar');perform pg_temp.logout();
 if (select estado from public.ventas where numero=990001)<>'pagado' or (select cantidad from public.stock_sucursal where producto_codigo='QA' and sucursal='qa') is distinct from stock then raise exception '[volver a cobrar]';end if;

 -- 3) Pagó en efectivo, turno ya cerrado: el cierre no cambia sus números y recibe el evento con el efectivo que suma.
 perform pg_temp.sold(990002,'ct','ci_ct_2',500);
 perform pg_temp.fix(1,pg_temp.pedir('mc_ct_990002','cambio','{"medio":"Cheque"}'),'22023','Elegí con qué pagó%','medio no admitido');
 perform pg_temp.fix(1,pg_temp.pedir('mc_ct_990002','cambio','{"medio":"Transferencia","ordenante":"Quien Paga","referencia":"op-1"}'),'22023','No cambiaste nada%','sin cambios');
 perform pg_temp.fix(1,pg_temp.pedir('mc_ct_990002','cambio','{"medio":"Efectivo"}'),null,null,'pasó a efectivo');
 select * into v from public.ventas where numero=990002;select * into m from public.movimientos_caja where id='mc_ct_990002';
 if m.medio_pago<>'Efectivo' or m.monto<>1000 or m.acreditacion is not null or m.metadata?'ordenante' or m.metadata#>>'{correcciones,0,medio}'<>'Transferencia' or v.estado<>'pagado' or v.medio_pago<>'Efectivo' then raise exception '[efectivo] % %',to_jsonb(m),to_jsonb(v);end if;
 select metadata->'eventos'->0 into e from public.cierres_caja where id='ci_ct_2';
 if e->>'tipo'<>'correccion_venta' or e->>'ref'<>'#990002' or (e->>'efectivo')::numeric<>1000 or (select esperado from public.cierres_caja where id='ci_ct_2')<>500 then raise exception '[cierre] %',e;end if;

 -- 4) Otra transferencia: sigue pendiente, con los datos nuevos; después se anula y en el cierre quedan los dos eventos.
 perform pg_temp.sold(990003,'consumidor-final','ci_ct_3');
 perform pg_temp.fix(1,pg_temp.pedir('mc_ct_990003','cambio','{"medio":"Transferencia","ordenante":"Otra Persona","referencia":"op-2"}'),null,null,'otra transferencia');
 select * into m from public.movimientos_caja where id='mc_ct_990003';
 if m.acreditacion<>'pendiente' or m.referencia<>'op-2' or m.metadata->>'ordenante'<>'Otra Persona' then raise exception '[otra transferencia] %',to_jsonb(m);end if;
 perform pg_temp.fix(1,pg_temp.pedir('mc_ct_990003','anulada'),null,null,'anular consumidor final');
 if (select estado from public.ventas where numero=990003)<>'pendiente_pago' or (select jsonb_array_length(metadata->'eventos') from public.cierres_caja where id='ci_ct_3')<>2 or (select metadata#>>'{eventos,1,cambios,0,anulado}' from public.cierres_caja where id='ci_ct_3')<>'true' then raise exception '[consumidor final]';end if;

 -- 5) Cobro de cuenta corriente: el cliente vuelve a deber exactamente lo que ese cobro había descontado.
 insert into public.cuenta_corriente_movimientos(id,cliente_id,orden,fecha,tipo,monto,comprobante) values('["ct",0]','ct',0,current_date-2,'venta',1500,'#1'),('["ct",1]','ct',1,current_date-1,'pago',1000,'-');
 insert into public.movimientos_caja(id,pedido_numero,pedido_venta_numero,tipo,canal,sucursal,medio_pago,monto,fecha,hora,usuario,acreditacion,recargo,metadata) values('mc_ct_cc',null,null,'cobro_cc','pos','qa','Transferencia',1000,current_date-1,'11:00','Cajera','pendiente',0,'{"clienteId":"ct"}');
 perform pg_temp.fix(1,pg_temp.pedir('mc_ct_cc','anulada'),null,null,'cuenta corriente');
 if pg_temp.cc_balance('ct')<>1500 or not exists(select 1 from public.cuenta_corriente_movimientos where id='["ct",2]' and tipo='venta' and monto=1000 and numero=3) then raise exception '[cuenta corriente] %',pg_temp.cc_balance('ct');end if;

 -- 6) Venta por pedido: baja lo cobrado y queda en el historial.
 insert into public.pedidos_venta(numero,etapa,cliente_id,vendedor,origen,sucursal,sucursal_entrega,descuento_pct,subtotal,descuento,flete_monto,total,fecha,hora,entrega,historial) values(990010,'solicitado','ct','QA','mostrador','qa','qa',0,3000,0,0,3000,current_date-1,'10:00','{"tipo":"retiro"}','[]');
 insert into public.movimientos_caja(id,pedido_numero,pedido_venta_numero,tipo,canal,sucursal,medio_pago,monto,fecha,hora,usuario,acreditacion,recargo,metadata) values('mc_ct_pv',null,990010,'cobro_pedido','pedidos','qa','Transferencia',1000,current_date-1,'11:00','Cajera','pendiente',0,'{"clienteId":"ct"}');
 insert into public.pedido_venta_pagos(id,pedido_numero,orden,fecha,hora,monto,medio,tipo,usuario,acreditacion,metadata) values('[990010,0]',990010,0,current_date-1,'11:00',1000,'Transferencia','seña','QA','pendiente','{"movimientoId":"mc_ct_pv"}');
 r=pg_temp.fix(1,pg_temp.pedir('mc_ct_pv','anulada'),null,null,'pedido');
 if (r->>'pendiente')::numeric<>3000 or (select acreditacion from public.pedido_venta_pagos where id='[990010,0]')<>'anulada' or (select jsonb_array_length(historial) from public.pedidos_venta where numero=990010)<>1 then raise exception '[pedido] %',r;end if;

 -- 7) Lo que no corresponde: acreditada (primero se revierte), venta con devolución, pedido cancelado, efectivo.
 perform pg_temp.sold(990004,'ct',null,0,'acreditada');
 perform pg_temp.fix(1,pg_temp.pedir('mc_ct_990004','anulada'),'22023','%revertir la acreditación%','acreditada');
 perform pg_temp.fix(1,pg_temp.pedir('mc_ct_nuevo','anulada'),'22023','La transferencia no existe%','efectivo');
 perform pg_temp.logout();update public.pedidos_venta set etapa='cancelado' where numero=990010;update public.movimientos_caja set acreditacion='pendiente',monto=1000 where id='mc_ct_pv';
 perform pg_temp.fix(1,pg_temp.pedir('mc_ct_pv','anulada'),'22023','El pedido%no admite%','pedido cancelado');
end $t$;
rollback;
select 'corregir-transferencia: OK' as resultado;
