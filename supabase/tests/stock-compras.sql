-- 23/12/2026 · Stock inicial en el alta y compra cuya mercadería ya llegó. No hay migración: prueba que el servidor acepta los pasos
-- que envía el sistema. Corre SOLO contra una base descartable; todo se revierte al final.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
create or replace function pg_temp.up(rows jsonb) returns jsonb language sql as $$select jsonb_build_object('upsert',rows,'delete','[]'::jsonb)$$;
do $t$
declare art jsonb='[{"codigo":"SC1","nombre":"Artículo nuevo QA","categoria":"Prueba","unidad":"Unidad","costo":100,"estado":"activo","publicado":false,"por_encargo":false,"stock_minimo":0,"metadata":{"ivaPct":21}}]';
 mov jsonb=jsonb_build_array(jsonb_build_object('id','sc-ms1','codigo','SC1','tipo','ingreso','cantidad',30,'sucursal','qa','usuario','QA','observacion','Stock inicial (alta del artículo)','fecha',current_date,'hora','10:00'));
 stk jsonb='[{"id":"[\"SC1\",\"qa\"]","producto_codigo":"SC1","sucursal":"qa","cantidad":30}]';
 item jsonb='{"id":"[\"sc-oc\",0]","orden_compra_id":"sc-oc","orden":0,"codigo":"SC1","nombre":"Artículo nuevo QA","cantidad":10,"cantidad_recibida":0,"costo_unitario":100,"metadata":{"ivaPct":21}}';
 oc jsonb=jsonb_build_object('id','sc-oc','numero',990001,'proveedor_id','sc-prov','sucursal','qa','fecha',current_date,'estado','enviada','usuario','QA','observaciones','','factura_id','sc-pm','pago','{"modalidad":"Cuenta corriente","plazoDias":15,"ivaBoleta":true,"ivaPct":0,"fleteModo":"pct","fletePct":7.5}'::jsonb);
 fac jsonb=jsonb_build_object('id','sc-pm','proveedor_id','sc-prov','tipo','factura','fecha',current_date,'comprobante','OC-990001','neto',1000,'iva',0,'total',1000,'vencimiento',current_date+15,'oc_id','sc-oc','provisoria',true,'detalle','OC-990001','usuario','QA','metadata','{"ivaPct":0,"importeIva21":0,"importeIva105":0}'::jsonb);
begin
 perform pg_temp.logout();
 insert into public.proveedores(id,nombre) values('sc-prov','Proveedor QA');
 insert into public.categorias(nombre) values('Prueba') on conflict do nothing;
 -- Por esto el sistema guarda en dos pasos: juntos se rechazan.
 perform pg_temp.expect_denied(1,'stock.adjust',jsonb_build_object('productos',pg_temp.up(art),'stock_sucursal',pg_temp.up(stk),'movimientos_stock',pg_temp.up(mov)),'{}','42501','%no modifica productos%','alta y stock juntos');
 perform pg_temp.expect_ok(1,'data.edit',jsonb_build_object('productos',pg_temp.up(art),'stock_sucursal',pg_temp.up(jsonb_set(stk,'{0,cantidad}','0'))),'{}','alta del artículo');
 perform pg_temp.expect_ok(1,'stock.adjust',jsonb_build_object('stock_sucursal',pg_temp.up(stk),'movimientos_stock',pg_temp.up(mov)),'{}','stock inicial');
 if (select cantidad from public.stock_sucursal where producto_codigo='SC1' and sucursal='qa')<>30 then raise exception '[stock inicial]';end if;
 -- Compra de un artículo que el proveedor no tiene asociado y recepción completa enseguida.
 perform pg_temp.expect_ok(1,'purchase.edit',jsonb_build_object('ordenes_compra',pg_temp.up(jsonb_build_array(oc)),'orden_compra_items',pg_temp.up(jsonb_build_array(item)),'movimientos_proveedor',pg_temp.up(jsonb_build_array(fac))),'{}','compra');
 -- Entrega al recibir y cuotas: se cambian sobre la compra ya cargada.
 oc=jsonb_set(oc,'{pago}',(oc->'pago')||'{"entrega":400,"cuotas":[{"monto":300,"vencimiento":"22/01/2027"},{"monto":300,"vencimiento":"22/02/2027"}]}');
 perform pg_temp.expect_ok(1,'purchase.edit',jsonb_build_object('ordenes_compra',pg_temp.up(jsonb_build_array(oc))),'{}','entrega y cuotas');
 if (select jsonb_array_length(pago->'cuotas') from public.ordenes_compra where id='sc-oc')<>2 then raise exception '[cuotas]';end if;
 -- El IVA es de la boleta: se corrige mientras la factura está a confirmar, sin tocar la compra ni sus artículos.
 perform pg_temp.expect_ok(1,'provider.record',jsonb_build_object('movimientos_proveedor',pg_temp.up(jsonb_build_array((select to_jsonb(m)-'row_revision' from public.movimientos_proveedor m where id='sc-pm')||'{"iva":210,"total":1210,"metadata":{"ivaPct":21,"importeIva21":210,"importeIva105":0}}'))),'{}','IVA de la boleta');
 if (select total from public.movimientos_proveedor where id='sc-pm')<>1210 then raise exception '[IVA de la boleta]';end if;
 perform pg_temp.expect_ok(1,'purchase.receive',jsonb_build_object('ordenes_compra',pg_temp.up(jsonb_build_array(oc||'{"estado":"recibida"}')),'orden_compra_items',pg_temp.up(jsonb_build_array(item||'{"cantidad_recibida":10}')),
  'movimientos_proveedor',pg_temp.up(jsonb_build_array((select to_jsonb(m)-'row_revision' from public.movimientos_proveedor m where id='sc-pm')||'{"provisoria":false,"comprobante":"A 0001-00000009"}')),
  'stock_sucursal',pg_temp.up(jsonb_set(stk,'{0,cantidad}','40')),'movimientos_stock',pg_temp.up(jsonb_build_array((mov->0)||'{"id":"sc-ms2","cantidad":10,"observacion":"Recepción OC-990001","costo_unit":100}'))),'{}','ingreso inmediato');
 if (select cantidad from public.stock_sucursal where producto_codigo='SC1' and sucursal='qa')<>40 then raise exception '[stock de la compra]';end if;
 if (select sum(total) from public.movimientos_proveedor where proveedor_id='sc-prov')<>1210 then raise exception '[deuda con el proveedor]';end if;
 perform pg_temp.expect_ok(1,'purchase.edit',jsonb_build_object('ordenes_compra',pg_temp.up(jsonb_build_array(jsonb_set(oc||'{"estado":"recibida"}','{pago,entregaFecha}','"23/12/2026"')))),'{}','cuotas después de recibir');
 perform pg_temp.expect_ok(1,'provider.pay',jsonb_build_object('movimientos_proveedor',pg_temp.up(jsonb_build_array(jsonb_build_object('id','sc-pago','proveedor_id','sc-prov','tipo','pago','fecha',current_date,'comprobante','OP-990001','total',400,'medio','Transferencia','sucursal','qa','detalle','Entrega','oc_id','sc-oc','usuario','QA')))),'{}','pago de la entrega');
 perform pg_temp.expect_denied(1,'provider.record',jsonb_build_object('movimientos_proveedor',pg_temp.up(jsonb_build_array((select to_jsonb(m)-'row_revision' from public.movimientos_proveedor m where id='sc-pm')||'{"iva":0,"total":1000}'))),'{}','42501','%inmutable%','factura confirmada');
end $t$;
rollback;
select 'stock-compras: OK' as resultado;
