-- P0 · R2 (D1): venta sin stock por modalidad, validada en el servidor (no solo en la interfaz).
--   Retiro inmediato: se rechaza si no hay stock suficiente.
--   Reparto a domicilio, acopio y por encargo: se permite sin stock (decisión del 27/10, ratificada en D1).
-- Corre SOLO contra una base descartable (scripts/test-security-sql.mjs); todo se revierte al final.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
do $t$
declare r jsonb;
begin
 -- Sin stock (0 unidades) y con crédito de sobra para aislar la regla de stock.
 perform pg_temp.logout();
 update public.stock_sucursal set cantidad=0 where producto_codigo='QA' and sucursal='qa';

 -- 1) Retiro inmediato sin stock: rechazado por el servidor, sin dejar rastro.
 perform pg_temp.seed_cc('s1',1000000,9701,100);
 perform pg_temp.expect_denied(1,'sale.collect',pg_temp.cc_collect_changes('s1',9701,100),'{}','42501','%stock%','retiro inmediato sin stock');
 if exists(select 1 from public.entregas where pedido_numero=9701) or (select estado from public.ventas where numero=9701)<>'esperando_cobro' then raise exception '[retiro] el rechazo dejó datos';end if;

 -- 2) Reparto a domicilio sin stock: permitido (se entrega cuando llegue la mercadería).
 perform pg_temp.seed_cc('s2',1000000,9702,100,0,'reparto');
 perform pg_temp.expect_ok(1,'sale.collect',pg_temp.cc_collect_changes('s2',9702,100,null,'reparto'),'{}','reparto sin stock');
 if (select estado from public.ventas where numero=9702)<>'pagado' or (select estado from public.entregas where pedido_numero=9702)<>'pendiente' then raise exception '[reparto] la venta o la entrega quedaron mal';end if;
 if (select cantidad from public.stock_sucursal where producto_codigo='QA' and sucursal='qa')<>0 then raise exception '[reparto] no debe tocar stock que no existe';end if;

 -- 3) Con stock, el retiro inmediato se permite y se descuenta al cobrar (23/12/2026).
 perform pg_temp.logout();
 update public.stock_sucursal set cantidad=5 where producto_codigo='QA' and sucursal='qa';
 perform pg_temp.seed_cc('s3',1000000,9703,100);
 perform pg_temp.expect_ok(1,'sale.collect',pg_temp.cc_collect_changes('s3',9703,100),'{}','retiro con stock');
 if (select cantidad from public.stock_sucursal where producto_codigo='QA' and sucursal='qa')<>4 then raise exception '[retiro] debe descontar la unidad al cobrar';end if;

 -- 4) Un stock insuficiente por un ticket anterior que todavía no se cobró también se rechaza.
 perform pg_temp.logout();
 update public.stock_sucursal set cantidad=1 where producto_codigo='QA' and sucursal='qa';
 perform pg_temp.seed_cc('s5',1000000,9700,100);
 perform pg_temp.seed_cc('s4',1000000,9704,100);
 perform pg_temp.expect_denied(1,'sale.collect',pg_temp.cc_collect_changes('s4',9704,100),'{}','42501','%stock%','stock comprometido por la reserva anterior');
end $t$;
rollback;
select 'p0-venta-sin-stock: OK' as resultado;
