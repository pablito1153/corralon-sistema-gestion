-- 23/12/2026 · Proveedor con deuda anterior al sistema. No hay migración: prueba que el servidor acepta los pasos que envía el sistema.
-- Corre SOLO contra una base descartable; todo se revierte al final.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
create or replace function pg_temp.up(rows jsonb) returns jsonb language sql as $$select jsonb_build_object('upsert',rows,'delete','[]'::jsonb)$$;
do $t$
declare prov jsonb='[{"id":"pd-1","nombre":"Proveedor importado QA","cuit":"","contacto":"","telefono":"","email":"","rubros":[],"notas":"","condicion_iva":"IVA por artículo","plazo_dias":45,"modalidades":["Transferencia"]}]';
 deuda jsonb;
begin
 perform pg_temp.logout();
 deuda=jsonb_build_array(jsonb_build_object('id','pd-m1','proveedor_id','pd-1','tipo','factura','fecha',current_date-20,'comprobante','A-1','neto',1000,'iva',0,'total',1000,'vencimiento',current_date+25,'detalle','Deuda anterior al sistema','usuario','QA','metadata','{"saldoInicial":true,"importeIva21":0,"importeIva105":0}'::jsonb),
  jsonb_build_object('id','pd-m2','proveedor_id','pd-1','tipo','factura','fecha',current_date,'comprobante','Saldo inicial','neto',500.5,'iva',0,'total',500.5,'vencimiento',current_date-3,'detalle','Deuda anterior al sistema','usuario','QA','metadata','{"saldoInicial":true}'::jsonb));
 perform pg_temp.expect_ok(1,'data.edit',jsonb_build_object('proveedores',pg_temp.up(prov)),'{}','alta del proveedor');
 perform pg_temp.expect_denied(3,'provider.record',jsonb_build_object('movimientos_proveedor',pg_temp.up(deuda)),'{}','42501','%','punto de venta no carga deudas');
 perform pg_temp.expect_ok(1,'provider.record',jsonb_build_object('movimientos_proveedor',pg_temp.up(deuda)),'{}','deuda anterior');
 if (select sum(total) from public.movimientos_proveedor where proveedor_id='pd-1' and tipo='factura' and (metadata->>'saldoInicial')::boolean)<>1500.5 then raise exception '[deuda] saldo';end if;
end $t$;
rollback;
select 'proveedores-deuda: OK' as resultado;
