-- P2 · D5 ofertas, D6 prioridad de precios, D8 combos (tope y vigencia) y venta bajo costo. Base descartable.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
do $t$
declare p public.productos;r numeric;hoy date=(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date;n int;line jsonb;
begin
 perform pg_temp.logout();
 insert into public.listas_precios(id,nombre,margen_pct,overrides) values('pos','Mostrador',20,'{}'),('pedidos','Pedidos',50,'{}') on conflict(id) do update set margen_pct=excluded.margen_pct,overrides='{}';
 update public.productos set costo=1000,margen_pct=null where codigo='QA';
 select * into p from public.productos where codigo='QA';
 -- D6: lista (20%) -> margen individual (40%) -> precio manual por canal.
 if business_internal.product_price(p,'pos')<>1200 then raise exception '[D6] margen de lista: %',business_internal.product_price(p,'pos');end if;
 update public.productos set margen_pct=40 where codigo='QA';select * into p from public.productos where codigo='QA';
 if business_internal.product_price(p,'pos')<>1400 or business_internal.product_price(p,'pedidos')<>1400 then raise exception '[D6] margen individual';end if;
 update public.listas_precios set overrides='{"QA":1999}' where id='pos';
 if business_internal.product_price(p,'pos')<>1999 or business_internal.product_price(p,'pedidos')<>1400 then raise exception '[D6] precio manual por canal';end if;
 update public.listas_precios set overrides='{}' where id='pos';

 -- D5: oferta del 10% desde ayer hasta mañana, solo en la sucursal qa.
 insert into public.ofertas(id,producto_codigo,tipo,valor,desde,hasta,sucursales) values('o1','QA','porcentaje',10,hoy-1,hoy+1,array['qa']);
 select count(*) into n from business_internal.oferta_precio('QA',1400,'qa',hoy) where precio=1260;if n<>1 then raise exception '[D5] la oferta del 10 por ciento no aplicó';end if;
 select count(*) into n from business_internal.oferta_precio('QA',1400,'other',hoy);if n<>0 then raise exception '[D5] la oferta se aplicó fuera de su sucursal';end if;
 select count(*) into n from business_internal.oferta_precio('QA',1400,'qa',hoy+2);if n<>0 then raise exception '[D5] oferta vencida aplicada';end if;
 select count(*) into n from business_internal.oferta_precio('QA',1400,'qa',hoy-2);if n<>0 then raise exception '[D5] oferta futura aplicada';end if;
 -- Un precio fijo por encima del precio base nunca sube el precio.
 insert into public.ofertas(id,producto_codigo,tipo,valor,desde,hasta) values('o2','QA','precio_fijo',9999,hoy,hoy);
 select count(*) into n from business_internal.oferta_precio('QA',1400,'qa',hoy) where oferta_id='o2';if n<>0 then raise exception '[D5] una oferta subió el precio';end if;
 -- Con dos ofertas gana la de menor precio, una sola (no se acumulan).
 insert into public.ofertas(id,producto_codigo,tipo,valor,desde,hasta) values('o3','QA','precio_fijo',1100,hoy,hoy);
 select precio into r from business_internal.oferta_precio('QA',1400,'qa',hoy);if r<>1100 then raise exception '[D5] debía ganar la mejor oferta, no %',r;end if;
 update public.ofertas set activa=false where id='o3';
 select precio into r from business_internal.oferta_precio('QA',1400,'qa',hoy);if r<>1260 then raise exception '[D5] oferta desactivada seguía aplicando: %',r;end if;
 begin insert into public.ofertas(id,producto_codigo,tipo,valor,desde,hasta) values('ox','QA','porcentaje',100,hoy,hoy);raise exception '[D5] se aceptó 100 por ciento';exception when check_violation then null;end;
 begin insert into public.ofertas(id,producto_codigo,tipo,valor,desde,hasta) values('oy','QA','porcentaje',10,hoy,hoy-1);raise exception '[D5] se aceptó una vigencia invertida';exception when check_violation then null;end;

 -- Línea canónica con oferta: queda registrada la oferta y el precio base.
 perform pg_temp.seed_cc('p2a',1000000,9801,100);
 update public.venta_items set precio=1260,costo=1000 where venta_numero=9801;
 perform pg_temp.login(1);
 line=business_internal.canonical_line((select to_jsonb(i) from public.venta_items i where venta_numero=9801),'pos',null);
 if (line->>'precio')::numeric<>1260 or line->'metadata'->>'ofertaId'<>'o1' or (line->'metadata'->>'precioBase')::numeric<>1400 then raise exception '[D5] línea sin oferta o sin trazabilidad: %',line;end if;

 -- Un cliente que todavía muestra el precio de lista (1400) es aceptado: el servidor fija el precio de la oferta (1260).
 line=business_internal.canonical_line(jsonb_set((select to_jsonb(i) from public.venta_items i where venta_numero=9801),'{precio}','1400'),'pos',null);
 if (line->>'precio')::numeric<>1260 then raise exception '[D5] el servidor no fijó el precio de la oferta: %',line;end if;
 begin perform business_internal.canonical_line(jsonb_set((select to_jsonb(i) from public.venta_items i where venta_numero=9801),'{precio}','1'),'pos',null);raise exception '[D5] se aceptó un precio manipulado';exception when sqlstate '42501' then null;end;

 -- D8: combos (archivado, vigencia, tope).
 perform pg_temp.logout();
 insert into public.combos(id,nombre,precio,precio_pedidos,publicado) values('kc1','Combo QA',5000,5000,true);
 insert into public.combo_componentes(id,combo_id,codigo,cantidad,orden) values('kc1-0','kc1','QA',2,0);
 perform pg_temp.login(1);
 line=jsonb_build_object('id','x','cantidad',1,'codigo','kc1','es_combo',true,'precio',5000,'metadata','{}'::jsonb);
 perform business_internal.canonical_line(line,'pos',null);
 perform pg_temp.logout();update public.combos set archivado=true where id='kc1';perform pg_temp.login(1);
 begin perform business_internal.canonical_line(line,'pos',null);raise exception '[D8] se vendió un combo archivado';exception when sqlstate '22023' then null;end;
 perform pg_temp.logout();update public.combos set archivado=false,vigente_hasta=hoy-1 where id='kc1';perform pg_temp.login(1);
 begin perform business_internal.canonical_line(line,'pos',null);raise exception '[D8] se vendió un combo vencido';exception when sqlstate '22023' then if sqlerrm not like '%vigencia%' then raise;end if;end;
 perform pg_temp.logout();update public.combos set vigente_hasta=null,vigente_desde=hoy+1 where id='kc1';perform pg_temp.login(1);
 begin perform business_internal.canonical_line(line,'pos',null);raise exception '[D8] se vendió un combo que aún no empezó';exception when sqlstate '22023' then null;end;
 perform pg_temp.logout();update public.combos set vigente_desde=null,tope_unidades=3 where id='kc1';perform pg_temp.login(1);
 -- Tope: ya se vendieron 2; una línea de 1 entra y una de 2 no.
 perform pg_temp.logout();
 insert into public.ventas(numero,cliente_id,sucursal,vendedor,estado,condicion,modalidad,subtotal,total,descuento,descuento_pct,fecha,hora,entrega) values(9802,'p2a','qa','QA','pagado','contado','retiro',5000,5000,0,0,current_date,'10:00','{"tipo":"retiro"}');
 insert into public.venta_items(id,venta_numero,codigo,nombre,cantidad,precio,costo,es_combo,componentes) values('[9802,0]',9802,'kc1','Combo QA',2,5000,2000,true,'[]');
 perform pg_temp.login(1);
 perform business_internal.canonical_line(line,'pos',null);
 begin perform business_internal.canonical_line(line||'{"cantidad":2}'::jsonb,'pos',null);raise exception '[D8] se superó el tope';exception when sqlstate '22023' then if sqlerrm not like '%agot%' then raise;end if;end;
 -- Una venta cancelada libera su cupo.
 perform pg_temp.logout();update public.ventas set estado='cancelado' where numero=9802;perform pg_temp.login(1);
 perform business_internal.canonical_line(line||'{"cantidad":3}'::jsonb,'pos',null);

 -- Venta bajo costo: rechazada salvo autorización del Dueño con motivo; Administración no autoriza.
 perform pg_temp.seed_cc('p2b',1000000,9803,100);
 perform pg_temp.logout();update public.venta_items set precio=1260,costo=1000 where venta_numero=9803;update public.ventas set descuento_pct=60 where numero=9803;
 perform set_config('peuser.operation_context','{}',true);
 perform set_config('peuser.request_id',gen_random_uuid()::text,true);perform set_config('peuser.operation','sale.prepare',true);
 perform pg_temp.login(1);
 begin perform business_internal.normalize_sales('{"ventas":{"upsert":[{"numero":9803}]}}'::jsonb);raise exception '[bajo costo] se permitió sin autorización';exception when sqlstate '42501' then null;end;
 perform set_config('peuser.operation_context','{"ventaBajoCosto":{"motivo":"Liquidación autorizada del stock"}}',true);
 perform pg_temp.login(2);
 begin perform business_internal.normalize_sales('{"ventas":{"upsert":[{"numero":9803}]}}'::jsonb);raise exception '[bajo costo] Administración autorizó';exception when sqlstate '42501' then null;end;
 perform pg_temp.login(1);
 perform business_internal.normalize_sales('{"ventas":{"upsert":[{"numero":9803}]}}'::jsonb);
 if not exists(select 1 from public.auditoria where tabla='ventas' and registro='9803' and accion='venta.bajo_costo') then raise exception '[bajo costo] sin auditoría';end if;
 delete from public.auditoria where registro='9803' and accion='venta.bajo_costo';
 perform set_config('peuser.operation_context','{"ventaBajoCosto":{"motivo":"corto"}}',true);
 begin perform business_internal.normalize_sales('{"ventas":{"upsert":[{"numero":9803}]}}'::jsonb);raise exception '[bajo costo] motivo corto aceptado';exception when sqlstate '42501' then null;end;
 -- Tolerancia de $0,50: es el máximo error de redondeo a pesos enteros del ingreso (sub y descuento se redondean). Igual al costo y hasta 0,50 por debajo
 -- NO se bloquean (no son pérdida real, solo redondeo); desde 0,51 por debajo sí. Como mucho se admite $0,50 por documento, sin acumulación sistemática.
 declare c numeric;
 begin
  perform set_config('peuser.operation_context','{}',true);
  select sum(cantidad*coalesce(costo,0)) into c from public.venta_items where venta_numero=9803;
  perform business_internal.check_below_cost('ventas',9803,c);
  perform business_internal.check_below_cost('ventas',9803,c-0.5);
  begin perform business_internal.check_below_cost('ventas',9803,c-0.51);raise exception '[tolerancia] se admitió una pérdida de más de $0,50';exception when sqlstate '42501' then null;end;
  -- El costo desconocido (0) nunca se toma como pérdida.
  update public.venta_items set costo=0 where venta_numero=9803;
  perform business_internal.check_below_cost('ventas',9803,1);
 end;
end $t$;
rollback;
select 'p2-precios-ofertas-combos: OK' as resultado;
