-- 24/12/2026 · Lo que va por medida (m³ de arena) se vende, se compra y se ajusta con decimales. No hay migración: prueba que el servidor
-- acepta lo que envía el sistema. Corre SOLO contra una base descartable; todo se revierte.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
create or replace function pg_temp.up(rows jsonb) returns jsonb language sql as $$select jsonb_build_object('upsert',rows,'delete','[]'::jsonb)$$;
create or replace function pg_temp.stk() returns numeric language sql as $$select cantidad from public.stock_sucursal where producto_codigo='QA' and sucursal='qa'$$;
create or replace function pg_temp.libre(ticket bigint default null) returns numeric language sql as $$select business_internal.free_stock_before('QA','qa',ticket)$$;
-- Emisión de un ticket nuevo, como la envía Punto de venta.
create or replace function pg_temp.ticket(sale bigint,cant numeric,modalidad text default 'retiro',item jsonb default '{}') returns jsonb language sql as $$
 select jsonb_build_object('ventas',pg_temp.up(jsonb_build_array(jsonb_build_object('numero',sale,'cliente_id','rc','sucursal','qa','vendedor','QA','estado','esperando_cobro','condicion','contado','modalidad',modalidad,'subtotal',(select business_internal.product_price(p,'pos')*cant from public.productos p where codigo='QA'),'total',(select business_internal.product_price(p,'pos')*cant from public.productos p where codigo='QA'),'descuento',0,'descuento_pct',0,'fecha',current_date,'hora','10:00','entrega',case when modalidad='reparto' then '{"tipo":"envio","direccion":"Dirección QA"}'::jsonb else '{"tipo":"retiro"}'::jsonb end,'metadata','{}'::jsonb))),
  'venta_items',pg_temp.up(jsonb_build_array(jsonb_build_object('id',format('[%s,0]',sale),'venta_numero',sale,'orden',0,'codigo','QA','nombre','Artículo ficticio','cantidad',cant,'precio',(select business_internal.product_price(p,'pos') from public.productos p where codigo='QA'),'costo',(select costo from public.productos where codigo='QA'),'es_combo',false,'componentes','[]'::jsonb,'metadata','{"ventaStock":true}'::jsonb||item))))$$;
do $t$
declare ch jsonb;pre numeric;
begin
 perform pg_temp.logout();
 insert into public.clientes(id,nombre,limite_credito) values('rc','Cliente decimales',1000000);
 update public.productos set unidad='Metro cúbico' where codigo='QA';
 update public.stock_sucursal set cantidad=4.75 where producto_codigo='QA' and sucursal='qa';
 select business_internal.product_price(p,'pos') into pre from public.productos p where codigo='QA';
 -- Vender 1,5 m³: el ticket reserva y el total es cantidad por precio.
 perform pg_temp.expect_ok(3,'sale.prepare',pg_temp.ticket(990101,1.5),'{}','ticket de 1,5');
 if pg_temp.libre()<>3.25 or (select total from public.ventas where numero=990101)<>round(pre*1.5,2) then raise exception '[ticket] libre % total %',pg_temp.libre(),(select total from public.ventas where numero=990101);end if;
 perform pg_temp.expect_denied(3,'sale.prepare',pg_temp.ticket(990102,3.5),'{}','22023','%otro pedido lo reservó%','más de lo libre');
 -- Cobrar una venta de 1,5 m³ descuenta exactamente 1,5.
 perform pg_temp.logout();perform pg_temp.seed_cc('rc',1000000,990103,pre*1.5);
 update public.venta_items set cantidad=1.5,precio=pre where venta_numero=990103;
 ch=pg_temp.cc_collect_changes('rc',990103,pre*1.5);
 ch=jsonb_set(jsonb_set(jsonb_set(jsonb_set(ch,'{entrega_items,upsert,0,cantidad}','1.5'),'{entrega_items,upsert,0,precio}',to_jsonb(pre)),'{movimientos_stock,upsert,0,cantidad}','1.5'),'{stock_sucursal,upsert,0,cantidad}','3.25');
 perform pg_temp.expect_denied(1,'sale.collect',jsonb_set(ch,'{movimientos_stock,upsert,0,cantidad}','1'),'{}','42501','%','descontar menos de lo vendido');
 perform pg_temp.expect_ok(1,'sale.collect',ch,'{}','cobro de 1,5');
 if pg_temp.stk()<>3.25 then raise exception '[cobro] stock %',pg_temp.stk();end if;
 -- Una baja de 0,25 m³.
 perform pg_temp.expect_ok(1,'stock.adjust',jsonb_build_object('stock_sucursal',pg_temp.up(jsonb_build_array((select (to_jsonb(x)-'row_revision')||'{"cantidad":3}' from public.stock_sucursal x where producto_codigo='QA' and sucursal='qa'))),
  'movimientos_stock',pg_temp.up(jsonb_build_array(jsonb_build_object('id','cd-ms','codigo','QA','tipo','ajuste','cantidad',-0.25,'sucursal','qa','usuario','QA','observacion','Ajuste','fecha',current_date,'hora','10:00')))),'{}','ajuste de 0,25');
 if pg_temp.stk()<>3 then raise exception '[ajuste] stock %',pg_temp.stk();end if;
end $t$;
rollback;
select 'cantidades-decimales: OK' as resultado;
