-- 30/12/2026 · Pedidos de algo que no está en el inventario. Corre SOLO contra una base descartable; todo se revierte.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
create or replace function pg_temp.up(variadic rows jsonb[]) returns jsonb language sql as $$select jsonb_build_object('upsert',to_jsonb(rows),'delete','[]'::jsonb)$$;
create or replace function pg_temp.pv(num bigint) returns jsonb language sql as $$select to_jsonb(v) from public.pedidos_venta v where numero=num$$;
create or replace function pg_temp.item(num bigint) returns jsonb language sql as $$select to_jsonb(v) from public.pedido_venta_items v where pedido_numero=num and orden=0$$;
create or replace function pg_temp.nuevo(num bigint,total numeric,q jsonb default null,precio numeric default 0,costo numeric default 0) returns jsonb language sql as $$select jsonb_build_object(
 'pedidos_venta',pg_temp.up(jsonb_build_object('numero',num,'etapa','presupuesto','cliente_id','qa','sucursal','qa','sucursal_entrega','qa','subtotal',total,'total',total,'descuento_pct',0,'fecha',current_date,'entrega','{"tipo":"retiro"}'::jsonb,'historial','[]'::jsonb,'metadata','{}'::jsonb)),
 'pedido_venta_items',pg_temp.up(jsonb_build_object('id',format('[%s,0]',num),'pedido_numero',num,'orden',0,'codigo',null,'nombre','Puerta de cedro','cantidad',2,'precio',precio,'costo',costo,
  'metadata',jsonb_build_object('ivaPct',0,'especial',jsonb_strip_nulls(jsonb_build_object('id','esp'||num,'descripcion','Puerta de cedro','unidad','Unidad QA','cotizado',q))))))$$;
create or replace function pg_temp.cotizado(num bigint,precio numeric,costo numeric,q jsonb) returns jsonb language sql as $$select jsonb_build_object(
 'pedidos_venta',pg_temp.up(pg_temp.pv(num)||jsonb_build_object('subtotal',precio*2,'total',precio*2)),
 'pedido_venta_items',pg_temp.up(jsonb_set(pg_temp.item(num)||jsonb_build_object('precio',precio,'costo',costo),'{metadata,especial,cotizado}',q)))$$;
-- Seña con el alta del artículo, su proveedor y la orden de compra, como lo manda la pantalla.
create or replace function pg_temp.sena(num bigint,monto numeric,cod text,costo_pantalla numeric default 0) returns jsonb language sql as $$select jsonb_build_object(
 'pedidos_venta',pg_temp.up(pg_temp.pv(num)||jsonb_build_object('historial','[{"etapa":"solicitado"}]'::jsonb,'encargo',jsonb_build_object('ocIds',jsonb_build_array('oc'||num)))),
 'pedido_venta_items',pg_temp.up(pg_temp.item(num)||jsonb_build_object('codigo',cod,'costo',costo_pantalla)),
 'productos',pg_temp.up(jsonb_build_object('codigo',cod,'nombre','Otro nombre','categoria','QA','unidad','Unidad QA','costo',costo_pantalla,'estado','activo','por_encargo',true,'metadata',jsonb_build_object('ivaPct',0,'pedidoEspecial','esp'||num))),
 'producto_proveedores',pg_temp.up(jsonb_build_object('id',format('["%s",0]',cod),'producto_codigo',cod,'proveedor_id','prx','orden',0,'costo',costo_pantalla,'principal',true)),
 'pedido_venta_pagos',pg_temp.up(jsonb_build_object('id',format('[%s,0]',num),'pedido_numero',num,'orden',0,'fecha',current_date,'hora','10:00','monto',monto,'medio','Efectivo','tipo','seña','usuario','QA','metadata',jsonb_build_object('movimientoId','mc'||num))),
 'movimientos_caja',pg_temp.up(jsonb_build_object('id','mc'||num,'pedido_venta_numero',num,'pedido_numero',null,'tipo','cobro_pedido','canal','pedidos','sucursal','qa','medio_pago','Efectivo','monto',monto,'fecha',current_date,'hora','10:00','usuario','QA','cliente_id','qa','metadata','{}'::jsonb)),
 'caja_movimientos',pg_temp.up(jsonb_build_object('id','cm'||num,'caja_id','["pedidos","qa"]','orden',num,'tipo','ingreso','descripcion','Cobro PV-'||num||' (seña)','monto',monto,'hora','10:00','usuario','QA','medio_pago','Efectivo','metadata',jsonb_build_object('movimientoId','mc'||num))),
 'ordenes_compra',pg_temp.up(jsonb_build_object('id','oc'||num,'numero',num,'proveedor_id','prx','sucursal','qa','fecha',current_date,'estado','enviada','usuario','QA','pedido_numero',num,'factura_id','pm'||num,'pago','{"modalidad":"Cuenta corriente","ivaPct":0,"ivaBoleta":true}'::jsonb,'metadata','{"pedidoCanal":"pedidos"}'::jsonb)),
 'orden_compra_items',pg_temp.up(jsonb_build_object('id',format('["oc%s",0]',num),'orden_compra_id','oc'||num,'orden',0,'codigo',cod,'nombre','Puerta de cedro','cantidad',2,'cantidad_recibida',0,'costo_unitario',costo_pantalla,'metadata','{"ivaPct":0}'::jsonb)),
 'movimientos_proveedor',pg_temp.up(jsonb_build_object('id','pm'||num,'proveedor_id','prx','tipo','factura','fecha',current_date,'comprobante','OC-'||num,'neto',costo_pantalla*2,'iva',0,'total',costo_pantalla*2,'vencimiento',current_date+30,'oc_id','oc'||num,'provisoria',true,'usuario','QA')))$$;
do $t$
declare ch jsonb;q jsonb='{"proveedorId":"prx","categoria":"QA","demoraDias":10}';n int;v timestamptz;
begin
 perform pg_temp.logout();
 insert into public.proveedores(id,nombre) values('prx','Proveedor ficticio');
 insert into public.cajas(id,canal,sucursal,abierta,monto_inicial) values('["pedidos","qa"]','pedidos','qa',true,0) on conflict(id) do update set abierta=true;
 select count(*) into n from public.productos;

 -- 1) El vendedor lo pide; si manda precio, no vale: queda a cotizar.
 perform pg_temp.expect_ok(3,'order.prepare',pg_temp.nuevo(990301,2000,q,1000,500),'{}','el vendedor lo pide');
 if (pg_temp.item(990301)->>'precio')::numeric<>0 or pg_temp.item(990301)->'metadata'->'especial'?'cotizado' or (pg_temp.pv(990301)->>'total')::numeric<>0 then raise exception '[1] el vendedor puso precio: %',pg_temp.item(990301);end if;
 perform pg_temp.expect_denied(3,'order.prepare',jsonb_set(pg_temp.nuevo(990302,0),'{pedido_venta_items,upsert,0,metadata,especial,unidad}','"Inventada"'),'{}','22023','%unidad%','unidad inexistente');
 perform pg_temp.expect_denied(3,'order.confirm',jsonb_build_object('pedidos_venta',pg_temp.up(pg_temp.pv(990301)||jsonb_build_object('etapa','solicitado','fecha_confirmacion',current_date))),'{}','22023','%Falta cotizar%','confirmar sin precio');

 -- 2) Administración cotiza, aunque hayan pasado las 24 horas: la vigencia corre desde ahora.
 perform pg_temp.logout();update public.pedidos_venta set metadata=jsonb_set(metadata,'{validezPrecio}','{"emitidoEn":"2026-01-01T00:00:00Z","venceEn":"2026-01-02T00:00:00Z"}') where numero=990301;
 perform pg_temp.expect_denied(2,'order.prepare',pg_temp.cotizado(990301,1000,0,q),'{}','22023','%costo y precio%','cotizar sin costo');
 perform pg_temp.expect_denied(2,'order.prepare',pg_temp.cotizado(990301,1000,500,q||'{"proveedorId":"nadie"}'),'{}','22023','%proveedor%','proveedor inexistente');
 perform pg_temp.expect_denied(2,'order.prepare',pg_temp.cotizado(990301,1000,500,q||'{"categoria":"nada"}'),'{}','22023','%categoría%','categoría inexistente');
 perform pg_temp.expect_denied(2,'order.prepare',pg_temp.cotizado(990301,400,500,q),'{}','42501','%por debajo del costo%','vender bajo el costo');
 perform pg_temp.expect_ok(2,'order.prepare',pg_temp.cotizado(990301,1000,500,q),'{}','cotizar');
 v=(pg_temp.pv(990301)->'metadata'->'validezPrecio'->>'venceEn')::timestamptz;
 if v<clock_timestamp()+interval '23 hours' or (pg_temp.pv(990301)->>'total')::numeric<>2000 or (pg_temp.item(990301)->>'costo')::numeric<>500 then raise exception '[2] % %',v,pg_temp.pv(990301);end if;
 -- El vendedor cambia la cantidad: conserva precio, costo y vigencia; si cambia lo pedido, vuelve a cotizarse.
 perform pg_temp.expect_ok(3,'order.prepare',jsonb_build_object('pedidos_venta',pg_temp.up(pg_temp.pv(990301)),'pedido_venta_items',pg_temp.up(pg_temp.item(990301)||'{"cantidad":4,"precio":1,"costo":0}')),'{}','cambiar cantidad');
 if (pg_temp.pv(990301)->>'total')::numeric<>4000 or (pg_temp.item(990301)->>'costo')::numeric<>500 then raise exception '[2b] %',pg_temp.pv(990301);end if;
 begin
  perform pg_temp.expect_ok(3,'order.prepare',jsonb_build_object('pedidos_venta',pg_temp.up(pg_temp.pv(990301)),'pedido_venta_items',pg_temp.up(pg_temp.item(990301)||'{"nombre":"Puerta de roble"}')),'{}','cambiar lo pedido');
  if (pg_temp.item(990301)->>'precio')::numeric<>0 or pg_temp.item(990301)->'metadata'->'especial'?'cotizado' then raise exception '[2c] %',pg_temp.item(990301);end if;
  raise exception 'deshacer' using errcode='P0099';
 exception when sqlstate 'P0099' then null;end;
 perform pg_temp.expect_ok(3,'order.prepare',jsonb_build_object('pedidos_venta',pg_temp.up(pg_temp.pv(990301)),'pedido_venta_items',pg_temp.up(pg_temp.item(990301)||'{"cantidad":2}')),'{}','volver a dos');

 -- 3) Sin seña se deriva a Caja y no nace nada; tampoco se puede dar por recibido.
 perform pg_temp.expect_ok(3,'order.confirm',jsonb_build_object('pedidos_venta',pg_temp.up(pg_temp.pv(990301)||jsonb_build_object('etapa','solicitado','fecha_confirmacion',current_date))),'{}','confirmar sin seña');
 perform pg_temp.expect_denied(3,'order.progress',jsonb_build_object('pedidos_venta',pg_temp.up(pg_temp.pv(990301)||jsonb_build_object('etapa','recibido','fecha_recibido',current_date))),'{}','22023','%Falta cobrar la seña%','recibir sin comprar');
 if (select count(*) from public.productos)<>n then raise exception '[3] nació un artículo sin seña';end if;

 -- 4) La seña: mínima del 50%, con el alta completa y los datos cotizados aunque quien cobra no vea costos.
 perform pg_temp.expect_denied(2,'order.collect',pg_temp.sena(990301,900,'99001'),'{}','22023','%seña de al menos%','menos de la mínima');
 perform pg_temp.expect_denied(2,'order.collect',pg_temp.sena(990301,1000,'99001')-'productos'-'producto_proveedores'-'orden_compra_items'-'ordenes_compra'-'movimientos_proveedor'-'pedido_venta_items','{}','22023','%Con la seña se da de alta%','cobrar sin dar de alta');
 perform pg_temp.expect_denied(2,'order.collect',jsonb_set(pg_temp.sena(990301,1000,'99001'),'{pedido_venta_items,upsert,0,codigo}','"QA"'),'{}','42501','%','pasar a otro artículo');
 perform pg_temp.expect_denied(2,'order.collect',jsonb_set(pg_temp.sena(990301,1000,'99001'),'{productos,upsert,0,metadata,pedidoEspecial}','"otro"'),'{}','42501','%ya cotizado%','alta ajena al pedido');
 ch=pg_temp.sena(990301,1000,'99001');
 perform pg_temp.expect_denied(2,'order.collect',jsonb_set(ch,'{productos,upsert}',(ch->'productos'->'upsert')||jsonb_build_array((select to_jsonb(p)||'{"nombre":"pisado"}' from public.productos p where codigo='QA'))),'{}','42501','%no modifica artículos%','pisar otro artículo');
 perform pg_temp.expect_ok(2,'order.collect',ch,'{}','seña con alta');
 if not exists(select 1 from public.productos where codigo='99001' and nombre='Puerta de cedro' and costo=500 and margen_pct=100 and por_encargo and not publicado)
  or not exists(select 1 from public.producto_proveedores where producto_codigo='99001' and proveedor_id='prx' and costo=500) then raise exception '[4] artículo: %',(select to_jsonb(p) from public.productos p where codigo='99001');end if;
 if pg_temp.item(990301)->>'codigo'<>'99001' or (pg_temp.item(990301)->>'costo')::numeric<>500 or (pg_temp.item(990301)->>'precio')::numeric<>1000 then raise exception '[4] renglón: %',pg_temp.item(990301);end if;
 if (select costo_unitario from public.orden_compra_items where orden_compra_id='oc990301')<>500 or (select total from public.movimientos_proveedor where id='pm990301')<>1000 then raise exception '[4] la compra quedó en cero';end if;

 -- 5) El segundo pedido de lo mismo usa el artículo que ya nació.
 perform pg_temp.expect_ok(1,'order.prepare',pg_temp.nuevo(990303,2000,q,1000,500),'{}','cotizado de entrada');
 ch=pg_temp.sena(990303,1000,'99001',500)-'productos'-'producto_proveedores';
 perform pg_temp.expect_ok(1,'order.confirm',jsonb_set(ch,'{pedidos_venta,upsert,0}',(ch->'pedidos_venta'->'upsert'->0)||jsonb_build_object('etapa','solicitado','fecha_confirmacion',current_date)),'{}','reusar el artículo');
 if (select count(*) from public.productos)<>n+1 then raise exception '[5] se duplicó el artículo';end if;

 -- 6) Vencido: el vendedor no conserva el precio viejo.
 perform pg_temp.expect_ok(1,'order.prepare',pg_temp.nuevo(990304,2000,q,1000,500),'{}','cotizado');
 perform pg_temp.logout();update public.pedidos_venta set metadata=jsonb_set(metadata,'{validezPrecio}','{"emitidoEn":"2026-01-01T00:00:00Z","venceEn":"2026-01-02T00:00:00Z"}') where numero=990304;
 perform pg_temp.expect_ok(3,'order.prepare',jsonb_build_object('pedidos_venta',pg_temp.up(jsonb_set(pg_temp.pv(990304),'{metadata,validezPrecio}','{"x":1}')),'pedido_venta_items',pg_temp.up(pg_temp.item(990304)||'{"cantidad":3}')),'{}','renovar vencido');
 if (pg_temp.item(990304)->>'precio')::numeric<>0 or pg_temp.item(990304)->'metadata'->'especial'?'cotizado' then raise exception '[6] %',pg_temp.item(990304);end if;

 -- 7) La seña mínima se configura.
 perform pg_temp.logout();update public.configuracion_empresa set metadata=coalesce(metadata,'{}')||'{"senaMinimaEspecialPct":30}' where id='empresa';
 if business_internal.special_minimum(990303)<>600 then raise exception '[7] %',business_internal.special_minimum(990303);end if;
end$t$;
rollback;
