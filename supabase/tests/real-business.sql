begin;
do $$
declare owner_id uuid;staff_id uuid=gen_random_uuid();branch_id text='qa-suc-'||gen_random_uuid()::text;customer_id text='qa-cli-'||gen_random_uuid()::text;product_code text='QA-'||gen_random_uuid()::text;category_name text='QA rubro '||gen_random_uuid()::text;stock_id text;line_id text;version bigint;response jsonb;request uuid;changes jsonb;header jsonb;sale_number bigint;stock_row jsonb;data jsonb;customer_row jsonb;customer_version bigint;stock_version bigint;stale_version bigint;order_number bigint;order_line_id text;
begin
 select id into owner_id from public.perfiles where rol_id='dueno' and activo limit 1;
 if owner_id is null then raise exception 'missing_owner';end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 select revision into version from public.business_revision where id;
 stock_id=jsonb_build_array(product_code,branch_id)::text;line_id='qa-line-'||gen_random_uuid()::text;
 changes=jsonb_build_object(
 'sucursales',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',branch_id,'nombre','Sucursal QA temporal','direccion','Dirección QA temporal','activa',true)),'delete','[]'::jsonb),
 'categorias',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('nombre',category_name)),'delete','[]'::jsonb),
 'clientes',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',customer_id,'nombre','Cliente QA temporal','limite_credito',0)),'delete','[]'::jsonb),
 'productos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('codigo',product_code,'nombre','Material QA temporal','categoria',category_name,'unidad','Unidad','costo',100,'stock_minimo',0,'estado','activo','publicado',false)),'delete','[]'::jsonb),
 'stock_sucursal',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',stock_id,'producto_codigo',product_code,'sucursal',branch_id,'cantidad',0)),'delete','[]'::jsonb));
 response=public.commit_business_changes(changes,version,gen_random_uuid());version=(response->>'revision')::bigint;
 if not exists(select 1 from public.productos where codigo=product_code and costo=100) then raise exception 'real_product_not_saved';end if;
 if exists(select 1 from public.catalog_products where codigo=product_code and visible) then raise exception 'unpublished_product_leaked';end if;
 select to_jsonb(p)-'created_at'-'updated_at'-'created_by'-'updated_by'-'row_revision' into stock_row from public.productos p where codigo=product_code;
 stock_row=jsonb_set(stock_row,'{publicado}','true');
 response=public.commit_business_changes(jsonb_build_object('productos',jsonb_build_object('upsert',jsonb_build_array(stock_row),'delete','[]'::jsonb)),version,gen_random_uuid());version=(response->>'revision')::bigint;
 execute 'set local role anon';
 if not exists(select 1 from public.catalog_products where codigo=product_code and visible) then raise exception 'published_product_not_public';end if;
 begin perform public.load_business_data();raise exception 'anonymous_business_access';exception when insufficient_privilege then null;end;
 execute 'reset role';
 changes=jsonb_build_object(
 'stock_sucursal',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',stock_id,'producto_codigo',product_code,'sucursal',branch_id,'cantidad',10)),'delete','[]'::jsonb),
 'movimientos_stock',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','qa-in-'||gen_random_uuid()::text,'codigo',product_code,'sucursal',branch_id,'tipo','ingreso','cantidad',10,'fecha',current_date,'usuario','QA')),'delete','[]'::jsonb));
 response=public.commit_business_changes(changes,version,gen_random_uuid());version=(response->>'revision')::bigint;
 if (select cantidad from public.stock_sucursal where id=stock_id)<>10 then raise exception 'stock_not_saved';end if;
 -- Per-row revisions allow independent edits but reject a stale shared balance.
 stale_version=version;
 select to_jsonb(c)-'created_at'-'updated_at'-'created_by'-'updated_by'-'row_revision',row_revision into customer_row,customer_version from public.clientes c where id=customer_id;
 select row_revision into stock_version from public.stock_sucursal where id=stock_id;
 customer_row=jsonb_set(customer_row,'{nombre}',to_jsonb('Cliente QA editado'::text));
 response=public.commit_business_changes(jsonb_build_object('clientes',jsonb_build_object('upsert',jsonb_build_array(customer_row),'delete','[]'::jsonb,'expected',jsonb_build_object(customer_id,customer_version))),stale_version,gen_random_uuid());version=(response->>'revision')::bigint;
 changes=jsonb_build_object('stock_sucursal',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',stock_id,'producto_codigo',product_code,'sucursal',branch_id,'cantidad',10)),'delete','[]'::jsonb,'expected',jsonb_build_object(stock_id,stock_version)));
 response=public.commit_business_changes(changes,stale_version,gen_random_uuid());version=(response->>'revision')::bigint;
 if response->'row_versions'->'stock_sucursal'->>stock_id is null then raise exception 'missing_row_versions';end if;
 begin perform public.commit_business_changes(changes,version,gen_random_uuid());raise exception 'stale_row_overwrite';exception when serialization_failure then null;end;
 -- A real role is checked on the server, independently of visible menu items.
 insert into auth.users(id,email) values(staff_id,'qa-sql-'||staff_id::text||'@example.invalid');
 insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales) values(staff_id,'Personal QA temporal','qa-sql-'||staff_id::text||'@example.invalid','vendedor_pos',false);
 insert into public.usuario_sucursales values(staff_id,branch_id);
 perform set_config('request.jwt.claim.sub',staff_id::text,true);
 data=public.load_business_data();
 if exists(select 1 from jsonb_array_elements(data->'tables'->'productos') p where (p->>'costo')::numeric<>0) then raise exception 'staff_cost_leaked';end if;
 begin perform public.commit_business_changes(jsonb_build_object('productos',jsonb_build_object('upsert',jsonb_build_array(stock_row),'delete','[]'::jsonb)),version,gen_random_uuid());raise exception 'staff_can_manage_products';exception when insufficient_privilege then null;end;
 select coalesce(max(numero),0)+1 into sale_number from public.ventas;
 header=jsonb_build_object('numero',sale_number,'cliente_id',customer_id,'sucursal',branch_id,'fecha',current_date,'hora','10:00','estado','esperando_cobro','modalidad','retiro','subtotal',0,'descuento',0,'total',0,'descuento_pct',0,'entrega',jsonb_build_object('costoEnvio',0));
 changes=jsonb_build_object('ventas',jsonb_build_object('upsert',jsonb_build_array(header),'delete','[]'::jsonb),'venta_items',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',line_id,'venta_numero',sale_number,'codigo',product_code,'nombre','Material QA temporal','cantidad',2,'precio',0,'costo',0,'es_combo',false,'orden',0)),'delete','[]'::jsonb));
 response=public.commit_business_changes(changes,version,gen_random_uuid());version=(response->>'revision')::bigint;
 if (select precio from public.venta_items where id=line_id)<>100 or (select total from public.ventas where numero=sale_number)<>200 then raise exception 'server_sale_pricing_failed';end if;
 -- Sales-order lines also receive server prices when the seller cannot see money.
 select coalesce(max(numero),0)+1 into order_number from public.pedidos_venta;order_line_id='qa-order-line-'||gen_random_uuid()::text;
 changes=jsonb_build_object('pedidos_venta',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('numero',order_number,'etapa','presupuesto','cliente_id',customer_id,'sucursal',branch_id,'sucursal_entrega',branch_id,'fecha',current_date,'descuento_pct',0,'flete',jsonb_build_object('modo','fijo','monto',50,'rural',false))),'delete','[]'::jsonb),'pedido_venta_items',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',order_line_id,'pedido_numero',order_number,'codigo',product_code,'nombre','Material QA temporal','cantidad',3,'precio',0,'costo',0,'orden',0)),'delete','[]'::jsonb));
 response=public.commit_business_changes(changes,version,gen_random_uuid());version=(response->>'revision')::bigint;
 if (select precio from public.pedido_venta_items where id=order_line_id)<>100 or (select total from public.pedidos_venta where numero=order_number)<>350 then raise exception 'server_order_pricing_failed';end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 select to_jsonb(v)-'created_at'-'updated_at'-'created_by'-'updated_by'-'row_revision' into header from public.ventas v where numero=sale_number;
 header=jsonb_set(header,'{estado}','"pagado"');
 changes=jsonb_build_object(
 'ventas',jsonb_build_object('upsert',jsonb_build_array(header),'delete','[]'::jsonb),
 'venta_pagos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','qa-payment-'||gen_random_uuid()::text,'venta_numero',sale_number,'medio','Efectivo','monto',200,'orden',0)),'delete','[]'::jsonb),
 'stock_sucursal',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',stock_id,'producto_codigo',product_code,'sucursal',branch_id,'cantidad',8)),'delete','[]'::jsonb),
 'movimientos_stock',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','qa-out-'||gen_random_uuid()::text,'codigo',product_code,'sucursal',branch_id,'tipo','egreso','cantidad',2,'fecha',current_date,'usuario','QA')),'delete','[]'::jsonb),
 'movimientos_caja',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','qa-cash-'||gen_random_uuid()::text,'pedido_numero',sale_number,'tipo','ingreso','canal','pos','sucursal',branch_id,'medio_pago','Efectivo','monto',200,'fecha',current_date,'usuario','QA')),'delete','[]'::jsonb));
 request=gen_random_uuid();response=public.commit_business_changes(changes,version,request);version=(response->>'revision')::bigint;
 perform public.commit_business_changes(changes,version-1,request);
 if (select cantidad from public.stock_sucursal where id=stock_id)<>8 then raise exception 'sale_stock_failed';end if;
 if (select sum(monto) from public.movimientos_caja where pedido_numero=sale_number)<>200 then raise exception 'payment_duplicated';end if;
 begin perform public.commit_business_changes('{}',version-1,gen_random_uuid());raise exception 'concurrency_not_enforced';exception when serialization_failure then null;end;
 begin perform public.commit_business_changes(jsonb_build_object('stock_sucursal',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',stock_id,'producto_codigo',product_code,'sucursal',branch_id,'cantidad',-1)),'delete','[]'::jsonb)),version,gen_random_uuid());raise exception 'negative_stock_accepted';exception when check_violation then null;end;
 if (select cantidad from public.stock_sucursal where id=stock_id)<>8 then raise exception 'failed_transaction_not_rolled_back';end if;
 if not exists(select 1 from public.auditoria where tabla='ventas' and registro=sale_number::text) then raise exception 'missing_audit';end if;
end; $$;
rollback;
select 'real relational workflow passed; all temporary data rolled back' as result;
