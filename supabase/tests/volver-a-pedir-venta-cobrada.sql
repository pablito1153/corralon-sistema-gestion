-- 30/12/2026 · Una venta cobrada puede pasar a otra orden de compra, y nada más. Corre SOLO contra una base descartable; todo se revierte.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
create or replace function pg_temp.up(variadic rows jsonb[]) returns jsonb language sql as $$select jsonb_build_object('upsert',to_jsonb(rows),'delete','[]'::jsonb)$$;
do $t$
declare v jsonb;oc jsonb;ch jsonb;
begin
 perform pg_temp.logout();perform pg_temp.seed_cc('rx',1000000,990301,500,0,'inmediata');
 insert into public.proveedores(id,nombre) values('prx','Proveedor ficticio');
 update public.ventas set estado='pagado',encargo='{"ocIds":["vieja"]}' where numero=990301;
 insert into public.ordenes_compra(id,numero,proveedor_id,sucursal,fecha,estado,usuario,pedido_numero,metadata) select 'vieja',990301,'prx','qa',current_date,'cancelada','QA',990301,'{"pedidoCanal":"pos"}';
 insert into public.orden_compra_items(id,orden_compra_id,orden,codigo,nombre,cantidad,cantidad_recibida,costo_unitario,metadata) values('["vieja",0]','vieja',0,'QA','Artículo ficticio',1,0,50,'{"ivaPct":0}');
 select to_jsonb(x) into v from public.ventas x where numero=990301;
 select to_jsonb(x)||'{"id":"nueva","numero":990302,"estado":"enviada"}' into oc from public.ordenes_compra x where id='vieja';
 ch=jsonb_build_object('ordenes_compra',pg_temp.up(oc,(select to_jsonb(x)||jsonb_build_object('metadata',x.metadata||'{"reemplazadaPor":"nueva"}') from public.ordenes_compra x where id='vieja')),
  'orden_compra_items',pg_temp.up('{"id":"[\"nueva\",0]","orden_compra_id":"nueva","orden":0,"codigo":"QA","nombre":"Artículo ficticio","cantidad":1,"cantidad_recibida":0,"costo_unitario":50,"metadata":{"ivaPct":0}}'));
 perform pg_temp.expect_denied(1,'purchase.edit',ch||jsonb_build_object('ventas',pg_temp.up(v||'{"encargo":{"ocIds":["nueva"]},"total":1}')),'{}','42501','%históricos%','cambiar el total de paso');
 perform pg_temp.expect_denied(1,'purchase.edit',ch||jsonb_build_object('ventas',pg_temp.up(v||'{"encargo":{"ocIds":["nueva"]},"medio_pago":"Cheque"}')),'{}','42501','%venta cobrada%','cambiar el medio de pago de paso');
 perform pg_temp.expect_denied(1,'sale.prepare',jsonb_build_object('ventas',pg_temp.up(v||'{"encargo":{"ocIds":["nueva"]}}')),'{}','42501','%históricos%','cambiar la orden fuera de una compra');
 perform pg_temp.expect_denied(3,'purchase.edit',ch||jsonb_build_object('ventas',pg_temp.up(v||'{"encargo":{"ocIds":["nueva"]}}')),'{}','42501','%','un vendedor no compra');
 perform pg_temp.expect_ok(1,'purchase.edit',ch||jsonb_build_object('ventas',pg_temp.up(v||'{"encargo":{"ocIds":["nueva"]}}')),'{}','volver a pedir');
 if (select encargo->'ocIds'->>0 from public.ventas where numero=990301)<>'nueva' then raise exception 'La venta no siguió a la orden nueva';end if;
end $t$;
rollback;
