-- 23/12/2026 · Descuento por pagar una compra a tiempo. Corre SOLO contra una base descartable; todo se revierte al final.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
create or replace function pg_temp.up(rows jsonb) returns jsonb language sql as $$select jsonb_build_object('upsert',rows,'delete','[]'::jsonb)$$;
create or replace function pg_temp.pago(n text,oc text,monto numeric,nota numeric) returns jsonb language sql as $$
 select jsonb_build_object('movimientos_proveedor',pg_temp.up(
  jsonb_build_array(jsonb_build_object('id','dc-p'||n,'proveedor_id','dc-prov','tipo','pago','fecha',current_date,'comprobante','OP-DC'||n,'total',monto,'medio','Transferencia','sucursal','qa','detalle','Pago','oc_id',oc,'usuario','QA'))
  ||case when nota is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('id','dc-n'||n,'proveedor_id','dc-prov','tipo','nota_credito','fecha',current_date,'comprobante','Descuento','total',nota,'detalle','Descuento','oc_id',oc,'usuario','QA','metadata',jsonb_build_object('descuentoPagoId','dc-p'||n))) end))$$;
create or replace function pg_temp.anula(n text,oc text,monto numeric,parte numeric) returns jsonb language sql as $$
 select jsonb_build_object('movimientos_proveedor',pg_temp.up(jsonb_build_array(jsonb_build_object('id','dc-r'||n,'proveedor_id','dc-prov','tipo','reverso_pago','fecha',current_date,'comprobante','ANUL','total',monto,'medio','Transferencia','detalle','x','oc_id',oc,'usuario','QA','metadata',jsonb_build_object('anulaPagoId','dc-p'||n,'descuentoAnulado',parte)))))$$;
do $t$
declare hoy date=(now() at time zone 'America/Argentina/Buenos_Aires')::date;ctx jsonb='{"reason":"Se cargó dos veces","paymentId":"dc-p1"}';
begin
 perform pg_temp.logout();
 insert into public.proveedores(id,nombre) values('dc-prov','Proveedor QA');
 insert into public.ordenes_compra(id,numero,proveedor_id,sucursal,fecha,estado,usuario,pago) values
  ('dc-a',990101,'dc-prov','qa',hoy-10,'enviada','QA','{"modalidad":"Transferencia","ivaPct":0,"descuento":{"pct":5,"dias":10}}'),
  ('dc-v',990102,'dc-prov','qa',hoy-11,'recibida','QA','{"modalidad":"Transferencia","ivaPct":0,"descuento":{"pct":5,"dias":10}}'),
  ('dc-e',990104,'dc-prov','qa',hoy-60,'enviada','QA','{"modalidad":"Transferencia","ivaPct":0,"descuento":{"pct":5,"dias":10}}'),
  ('dc-l',990105,'dc-prov','qa',hoy-60,'recibida','QA','{"modalidad":"Transferencia","ivaPct":0,"descuento":{"pct":5,"dias":10}}'),
  ('dc-t',990106,'dc-prov','qa',hoy-60,'recibida','QA','{"modalidad":"Transferencia","ivaPct":0,"descuento":{"pct":5,"dias":10}}'),
  ('dc-s',990103,'dc-prov','qa',hoy,'enviada','QA','{"modalidad":"Transferencia","ivaPct":0}');
 insert into public.movimientos_proveedor(id,proveedor_id,tipo,fecha,comprobante,neto,iva,total,oc_id,provisoria,usuario)
  select 'dc-f'||right(id,1),'dc-prov','factura',fecha,'OC',1000,0,1000,id,true,'QA' from public.ordenes_compra where id in('dc-a','dc-v','dc-s','dc-e','dc-l','dc-t');
 -- El plazo corre desde la última llegada: dc-l terminó de llegar hace 10 días y dc-t hace 11.
 insert into public.movimientos_stock(id,codigo,tipo,cantidad,sucursal,usuario,observacion,fecha,hora) values
  ('dc-m1','QA','ingreso',1,'qa','QA','Recepción OC-990105',hoy-30,'10:00'),('dc-m2','QA','ingreso',1,'qa','QA','Recepción OC-990105',hoy-10,'10:00'),('dc-m3','QA','ingreso',1,'qa','QA','Recepción OC-990106',hoy-11,'10:00');
 perform pg_temp.expect_denied(1,'provider.pay',pg_temp.pago('t','dc-t',950,50),'{}','22023','%venció%','llegó hace 11 días');
 perform pg_temp.expect_ok(1,'provider.pay',pg_temp.pago('l','dc-l',950,50),'{}','compra vieja que llegó hace 10 días');
 perform pg_temp.expect_ok(1,'provider.pay',pg_temp.pago('e','dc-e',950,50),'{}','todavía no llegó: el plazo no empezó');
 perform pg_temp.expect_denied(1,'provider.pay',pg_temp.pago('v','dc-v',950,50),'{}','22023','%venció%','plazo vencido');
 perform pg_temp.expect_denied(1,'provider.pay',pg_temp.pago('s','dc-s',950,50),'{}','42501','%no tiene un descuento%','compra sin descuento');
 perform pg_temp.expect_denied(1,'provider.pay',pg_temp.pago('x','dc-a',900,100),'{}','22023','%supera el 5%','más que lo acordado');
 perform pg_temp.expect_denied(1,'provider.pay',pg_temp.pago('x','dc-a',500,50),'{}','22023','%cancela toda la compra%','pago parcial con descuento');
 perform pg_temp.expect_denied(1,'provider.record',jsonb_build_object('movimientos_proveedor',pg_temp.up(jsonb_build_array(pg_temp.pago('x','dc-a',950,50)->'movimientos_proveedor'->'upsert'->1))),'{}','42501','%junto con el pago%','descuento sin pago');
 -- Último día del plazo: vale.
 perform pg_temp.expect_ok(1,'provider.pay',pg_temp.pago('1','dc-a',950,50),'{}','pago en término');
 perform pg_temp.expect_denied(1,'provider.void_payment',pg_temp.anula('1','dc-a',950,0),ctx,'42501','%compensar exactamente%','anular sin devolver el descuento');
 perform pg_temp.expect_denied(1,'provider.void_payment',pg_temp.anula('1','dc-a',1000,0),ctx,'42501','%compensar exactamente%','anular sin indicar el descuento');
 perform pg_temp.expect_ok(1,'provider.void_payment',pg_temp.anula('1','dc-a',1000,50),ctx,'anulación con descuento');
 if (select sum(case when tipo in('factura','reverso_pago') then total else -total end) from public.movimientos_proveedor where oc_id='dc-a')<>1000 then raise exception '[la deuda vuelve completa]';end if;
 -- Anulado el pago, el descuento se puede volver a usar una vez.
 perform pg_temp.expect_ok(1,'provider.pay',pg_temp.pago('2','dc-a',950,50),'{}','se vuelve a pagar en término');
 -- Un pago sin descuento se registra y se anula como siempre.
 perform pg_temp.expect_ok(1,'provider.pay',pg_temp.pago('3','dc-v',1000,null),'{}','pago del total fuera de término');
 perform pg_temp.expect_ok(1,'provider.void_payment',pg_temp.anula('3','dc-v',1000,0),'{"reason":"Se cargó dos veces","paymentId":"dc-p3"}','anulación común');
end $t$;
rollback;
select 'descuento-compras: OK' as resultado;
