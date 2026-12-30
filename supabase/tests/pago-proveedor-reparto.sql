-- 28/12/2026 · Pago a proveedor por monto. No hay migración: prueba que el servidor acepta y conserva el reparto que envía el sistema.
-- Corre SOLO contra una base descartable; todo se revierte al final.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
create or replace function pg_temp.mov(x jsonb) returns jsonb language sql as $$select jsonb_build_object('movimientos_proveedor',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('proveedor_id','pr-1','fecha',current_date,'detalle','','usuario','QA')||x),'delete','[]'::jsonb))$$;
do $t$
declare reparto jsonb='[{"facturaId":"pr-f1","ocId":"pr-oc","monto":100000},{"facturaId":"pr-f2","ocId":null,"monto":20000}]';
begin
 perform pg_temp.logout();
 insert into public.proveedores(id,nombre) values('pr-1','Proveedor QA');
 insert into public.ordenes_compra(id,numero,proveedor_id,sucursal,fecha,estado,usuario,pago) values('pr-oc',990201,'pr-1','qa',current_date,'enviada','QA','{"modalidad":"Transferencia","ivaPct":0}');
 insert into public.movimientos_proveedor(id,proveedor_id,tipo,fecha,comprobante,neto,iva,total,vencimiento,oc_id,provisoria,usuario) values
  ('pr-f1','pr-1','factura',current_date,'OC',100000,0,100000,current_date+5,'pr-oc',true,'QA'),('pr-f2','pr-1','factura',current_date,'A-2',100000,0,100000,current_date+20,null,false,'QA');
 perform pg_temp.expect_ok(1,'provider.pay',pg_temp.mov(jsonb_build_object('id','pr-p1','tipo','pago','comprobante','OP-PR1','total',120000,'medio','Transferencia','sucursal','qa','metadata',jsonb_build_object('aplicaciones',reparto))),'{}','pago repartido');
 if (select metadata->'aplicaciones' from public.movimientos_proveedor where id='pr-p1') is distinct from reparto then raise exception '[reparto] no se conservó';end if;
 -- Cancelar la orden: la nota de crédito anula toda la factura, porque el pago general no está atado a la orden.
 perform pg_temp.expect_ok(1,'purchase.edit',jsonb_build_object('ordenes_compra',jsonb_build_object('upsert',jsonb_build_array((select to_jsonb(o)-'row_revision'||'{"estado":"cancelada"}' from public.ordenes_compra o where id='pr-oc')),'delete','[]'::jsonb))
  ||pg_temp.mov('{"id":"pr-n1","tipo":"nota_credito","comprobante":"Anulación OC","total":100000,"oc_id":"pr-oc"}'),'{}','cancelar la orden cubierta por un pago general');
 perform pg_temp.expect_ok(1,'provider.void_payment',pg_temp.mov('{"id":"pr-r1","tipo":"reverso_pago","comprobante":"ANUL","total":120000,"medio":"Transferencia","sucursal":"qa","metadata":{"anulaPagoId":"pr-p1"}}'),'{"reason":"Se cargó dos veces","paymentId":"pr-p1"}','anular el pago repartido');
end $t$;
rollback;
select 'pago-proveedor-reparto: OK' as resultado;
