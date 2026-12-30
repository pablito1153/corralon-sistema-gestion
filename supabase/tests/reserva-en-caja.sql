-- 23/12/2026 · Reserva al enviar el ticket a Caja, descuento al cobrar. Corre SOLO contra una base descartable; todo se revierte.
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
declare ch jsonb;ent jsonb;
begin
 perform pg_temp.logout();
 insert into public.clientes(id,nombre,limite_credito) values('rc','Cliente reserva',1000000);
 update public.stock_sucursal set cantidad=3 where producto_codigo='QA' and sucursal='qa';
 -- 1) Emitir reserva sin mover el stock.
 perform pg_temp.expect_ok(3,'sale.prepare',pg_temp.ticket(990001,2),'{}','ticket de 2');
 if pg_temp.stk()<>3 or pg_temp.libre()<>1 or pg_temp.libre(990001)<>3 then raise exception '[reserva] stock % libre % propio %',pg_temp.stk(),pg_temp.libre(),pg_temp.libre(990001);end if;
 -- 2) Otro vendedor no puede llevarse lo reservado; en reparto sí se anota.
 perform pg_temp.expect_denied(3,'sale.prepare',pg_temp.ticket(990002,2),'{}','22023','%otro pedido lo reservó%','ticket sobre lo reservado');
 perform pg_temp.expect_denied(3,'sale.prepare',pg_temp.ticket(990002,2,'reparto','{"retira":true}'),'{}','22023','%otro pedido lo reservó%','parte que se retira en un reparto');
 perform pg_temp.expect_ok(3,'sale.prepare',pg_temp.ticket(990002,1),'{}','ticket por lo que queda');
 perform pg_temp.expect_ok(3,'sale.prepare',pg_temp.ticket(990003,5,'reparto'),'{}','reparto sin stock');
 -- 3) Cancelar libera.
 perform pg_temp.expect_ok(1,'sale.cancel',jsonb_build_object('ventas',pg_temp.up(jsonb_build_array((select to_jsonb(v)||'{"estado":"cancelado"}' from public.ventas v where numero=990003)))),'{}','cancelar');
 if pg_temp.libre()<>0 then raise exception '[cancelar reparto] libre %',pg_temp.libre();end if;
 perform pg_temp.expect_ok(1,'sale.cancel',jsonb_build_object('ventas',pg_temp.up(jsonb_build_array((select to_jsonb(v)||'{"estado":"cancelado"}' from public.ventas v where numero=990001)))),'{}','cancelar el primero');
 if pg_temp.libre()<>2 or pg_temp.stk()<>3 then raise exception '[cancelar] libre % stock %',pg_temp.libre(),pg_temp.stk();end if;
 perform pg_temp.logout();update public.ventas set estado='cancelado' where numero=990002;
 -- 4) Prioridad: con una sola unidad cobra el primero que se envió; el segundo no se la puede llevar.
 update public.stock_sucursal set cantidad=1 where producto_codigo='QA' and sucursal='qa';
 perform pg_temp.seed_cc('rc',1000000,990011,100);perform pg_temp.seed_cc('rc',1000000,990012,100);
 perform pg_temp.expect_denied(1,'sale.collect',pg_temp.cc_collect_changes('rc',990012,100),'{}','42501','%stock%','el segundo antes que el primero');
 -- Una transferencia o un ajuste ajenos al cobro miran todos los tickets.
 if pg_temp.libre()<>-1 then raise exception '[dos tickets] libre %',pg_temp.libre();end if;
 -- 5) Un sistema viejo que todavía manda la reserva recibe un aviso claro.
 ch=pg_temp.cc_collect_changes('rc',990011,100);
 perform pg_temp.expect_denied(1,'sale.collect',jsonb_set(ch,'{entregas,upsert,0,metadata,reservado}','{"QA":1}'),'{}','22023','%Recargá la página%','sistema viejo');
 perform pg_temp.expect_denied(1,'sale.collect',ch-'stock_sucursal'-'movimientos_stock','{}','42501','%','cobrar sin descontar');
 -- 6) Cobrar descuenta y el retiro posterior solo marca la entrega.
 perform pg_temp.expect_ok(1,'sale.collect',ch,'{}','cobro');
 if pg_temp.stk()<>0 then raise exception '[cobro] stock %',pg_temp.stk();end if;
 select to_jsonb(e) into ent from public.entregas e where pedido_numero=990011;
 perform pg_temp.expect_ok(1,'delivery.edit',jsonb_build_object('entregas',pg_temp.up(jsonb_build_array(jsonb_set(jsonb_set(ent,'{estado}','"entregado"'),'{metadata}',(ent->'metadata')||'{"retirado":[1]}')))),'{}','retiro');
 if pg_temp.stk()<>0 or (select estado from public.entregas where pedido_numero=990011)<>'entregado' then raise exception '[retiro]';end if;
 -- 7) Lo cobrado con la regla anterior conserva su reserva y se descuenta al retirar.
 perform pg_temp.logout();
 update public.ventas set estado='cancelado' where numero=990012;
 update public.stock_sucursal set cantidad=4 where producto_codigo='QA' and sucursal='qa';
 perform pg_temp.seed_cc('rc',1000000,990021,100);update public.ventas set estado='pagado' where numero=990021;
 insert into public.entregas(id,pedido_numero,pedido_venta_numero,cliente_id,sucursal,direccion,fecha_prevista,estado,historial,metadata) values('ent_vieja',990021,null,'rc','qa','Retira en galpón',current_date,'listo_despacho','[]','{"tipo":"inmediata","despacho":"galpon","reservado":{"QA":1}}');
 insert into public.entrega_items(id,entrega_id,codigo,nombre,cantidad,precio,costo) values('["ent_vieja",0]','ent_vieja','QA','Artículo ficticio',1,100,100);
 if pg_temp.libre()<>3 then raise exception '[anterior] libre %',pg_temp.libre();end if;
 select to_jsonb(e) into ent from public.entregas e where id='ent_vieja';
 perform pg_temp.expect_ok(1,'delivery.stock',jsonb_build_object('entregas',pg_temp.up(jsonb_build_array(jsonb_set(jsonb_set(ent,'{estado}','"entregado"'),'{metadata,reservado}','{"QA":0}'))),
  'stock_sucursal',pg_temp.up(jsonb_build_array((select to_jsonb(s)||'{"cantidad":3}' from public.stock_sucursal s where id='["QA","qa"]'))),
  'movimientos_stock',pg_temp.up(jsonb_build_array(jsonb_build_object('id','ms_vieja','codigo','QA','tipo','egreso','cantidad',1,'sucursal','qa','usuario','QA','observacion','Retiro #990021','fecha',current_date,'hora','10:00')))),'{}','retiro anterior');
 if pg_temp.stk()<>3 or pg_temp.libre()<>3 then raise exception '[anterior] stock % libre %',pg_temp.stk(),pg_temp.libre();end if;
end $t$;
-- 8) Un combo reserva sus componentes.
do $t$
begin
 perform pg_temp.logout();perform pg_temp.seed_cc('rc',1000000,990031,100);
 update public.venta_items set es_combo=true,codigo=null,cantidad=2,componentes='[{"codigo":"QA","cantidad":1}]' where venta_numero=990031;
 if pg_temp.libre()<>1 then raise exception '[combo] libre %',pg_temp.libre();end if;
end $t$;
rollback;
select 'reserva-en-caja: OK' as resultado;
