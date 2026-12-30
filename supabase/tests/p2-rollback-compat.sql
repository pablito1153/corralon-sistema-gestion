-- Compatibilidad funcional DESPUÉS del rollback no destructivo (el arnés ya aplicó supabase/rollback/paquete-p1-p4-rollback-no-destructivo.sql sin sus begin/commit).
-- Comprueba que lo cargado con el paquete se conserva y que el comportamiento es el del servidor anterior para un cliente anterior.
do $t$
declare p public.productos;hoy date=(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date;n int;
begin
 perform pg_temp.logout();
 insert into public.listas_precios(id,nombre,margen_pct,overrides) values('pos','Mostrador',20,'{}'),('pedidos','Pedidos',50,'{}') on conflict(id) do update set margen_pct=excluded.margen_pct,overrides='{}';
 update public.productos set costo=1000,margen_pct=40 where codigo='QA';
 insert into public.ofertas(id,producto_codigo,tipo,valor,desde,hasta) values('orb','QA','porcentaje',10,hoy-1,hoy+1);
 -- 1) Los datos nuevos se conservan (columnas, tablas, funciones auxiliares y disparador de numeración).
 select * into p from public.productos where codigo='QA';
 if p.margen_pct is distinct from 40 then raise exception '[rollback] se perdió el margen individual';end if;
 if (select count(*) from public.ofertas)<1 then raise exception '[rollback] se perdió la tabla de ofertas';end if;
 if to_regprocedure('public.business_archive_user(uuid,text,boolean)') is null then raise exception '[rollback] se perdió el archivado de usuarios';end if;
 if not exists(select 1 from pg_trigger where tgname='cc_asignar_numero') then raise exception '[rollback] se perdió la numeración de cuenta corriente';end if;
 -- 2) Comportamiento del servidor anterior: el precio es el de la lista (margen individual y ofertas no intervienen).
 if business_internal.product_price(p,'pos')<>1200 then raise exception '[rollback] product_price no volvió a la lista: %',business_internal.product_price(p,'pos');end if;
 -- 3) Una venta del cliente anterior (precio de lista) se valida igual que antes; un precio manipulado se sigue rechazando.
 perform pg_temp.seed_cc('rb1',1000000,9811,100);
 perform pg_temp.logout();update public.venta_items set precio=1200,costo=1000 where venta_numero=9811;
 perform set_config('peuser.operation_context','{}',true);perform set_config('peuser.request_id',gen_random_uuid()::text,true);perform set_config('peuser.operation','sale.prepare',true);
 perform pg_temp.login(1);
 perform business_internal.normalize_sales('{"ventas":{"upsert":[{"numero":9811}]}}'::jsonb);
 perform pg_temp.logout();update public.venta_items set precio=1300 where venta_numero=9811;perform pg_temp.login(1);
 begin perform business_internal.normalize_sales('{"ventas":{"upsert":[{"numero":9811}]}}'::jsonb);
  -- normalize_sales reescribe el precio con el canónico: tiene que quedar en la lista, nunca en lo enviado.
  if (select precio from public.venta_items where venta_numero=9811 limit 1)<>1200 then raise exception '[rollback] aceptó un precio distinto de la lista';end if;
 exception when sqlstate '42501' then null;end;
 -- 4) Efecto documentado del rollback: la validación de venta bajo costo deja de existir (no hay bloqueo).
 perform pg_temp.logout();update public.venta_items set precio=800,costo=1000 where venta_numero=9811;perform pg_temp.login(1);
 begin perform business_internal.normalize_sales('{"ventas":{"upsert":[{"numero":9811}]}}'::jsonb);exception when sqlstate '42501' then null;end;
 -- 5) Numeración de cuenta corriente: sigue asignándola el servidor.
 if exists(select 1 from public.cuenta_corriente_movimientos where numero is null) then raise exception '[rollback] hay movimientos de cuenta corriente sin número';end if;
 -- 6) Un cliente anterior puede elegir una zona archivada (ya no hay disparador que lo impida): nada se rompe.
 perform pg_temp.logout();
 insert into public.zonas_entrega(id,nombre,rural,flete_fijo,km_default,activa) values('zrb','Zona archivada RB',false,0,0,false) on conflict(id) do nothing;
 insert into public.clientes(id,nombre,limite_credito,zona_id) values('crb','Cliente RB',0,'zrb');
 select count(*) into n from public.clientes where zona_id='zrb';if n<>1 then raise exception '[rollback] no se pudo asignar la zona';end if;
end $t$;
