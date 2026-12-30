-- Verifica RPCs reales y revierte todos los datos y revisiones de prueba.
do $qa$
declare owner_id uuid; prefix text='qa-pedido-acopio-'||gen_random_uuid()::text; branch text; client text; product text; category text; acopio text;
 number bigint; version bigint; before_data jsonb; data jsonb; changes jsonb; result jsonb; pedido jsonb; stock jsonb; material jsonb;
begin
 select id into owner_id from public.perfiles where rol_id='dueno' and activo limit 1;
 if owner_id is null then raise exception 'missing_owner';end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);before_data=public.load_business_data();
 branch=prefix||'-branch';client=prefix||'-client';product=prefix||'-product';category=prefix||'-category';acopio=prefix||'-acopio';
 begin
  select coalesce(max(numero),0)+1 into number from public.pedidos_venta;
  pedido=jsonb_build_object('numero',number,'etapa','recibido','cliente_id',client,'sucursal',branch,'sucursal_entrega',branch,'fecha',current_date,'subtotal',10000,'total',10000,'descuento',0,'flete_monto',0,'entrega',jsonb_build_object('tipo','retiro'),'historial','[]'::jsonb);
  stock=jsonb_build_object('id',prefix||'-stock','producto_codigo',product,'sucursal',branch,'cantidad',2);
  changes=jsonb_build_object(
   'sucursales',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',branch,'nombre','Sucursal QA acopio','activa',true)),'delete','[]'::jsonb),
   'categorias',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('nombre',category)),'delete','[]'::jsonb),
   'clientes',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',client,'nombre','Cliente QA acopio','limite_credito',0)),'delete','[]'::jsonb),
   'productos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('codigo',product,'nombre','Material QA acopio','categoria',category,'unidad','Unidad','costo',500,'estado','activo','por_encargo',true,'publicado',false)),'delete','[]'::jsonb),
   'stock_sucursal',jsonb_build_object('upsert',jsonb_build_array(stock),'delete','[]'::jsonb),
   'pedidos_venta',jsonb_build_object('upsert',jsonb_build_array(pedido),'delete','[]'::jsonb),
   'pedido_venta_items',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-item','pedido_numero',number,'codigo',product,'nombre','Material QA acopio','cantidad',10,'precio',1000,'costo',500)),'delete','[]'::jsonb),
   'pedido_venta_pagos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-payment','pedido_numero',number,'fecha',current_date,'tipo','seña','medio','Efectivo','monto',3000)),'delete','[]'::jsonb)
  );
  select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,gen_random_uuid());
  pedido=pedido||jsonb_build_object('etapa','entregado','fecha_entregado',current_date,'entrega',jsonb_build_object('tipo','acopio','contrarrembolso',false),'metadata',jsonb_build_object('acopioId',acopio));
  stock=stock||jsonb_build_object('cantidad',12);
  material=jsonb_build_object('id',prefix||'-material','acopio_id',acopio,'codigo',product,'nombre','Material QA acopio','comprado',10,'retirado',0);
  changes=jsonb_build_object(
   'pedidos_venta',jsonb_build_object('upsert',jsonb_build_array(pedido),'delete','[]'::jsonb),
   'stock_sucursal',jsonb_build_object('upsert',jsonb_build_array(stock),'delete','[]'::jsonb),
   'movimientos_stock',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-reservation','codigo',product,'sucursal',branch,'tipo','ingreso','cantidad',10,'fecha',current_date,'observacion','Pase de PV a acopio (material reservado)','metadata',jsonb_build_object('pedidoVentaNumero',number,'acopioId',acopio))),'delete','[]'::jsonb),
   'acopios',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',acopio,'cliente_id',client,'sucursal',branch,'fecha',current_date,'pedido_venta_numero',number,'total_venta',10000,'historial','[]'::jsonb)),'delete','[]'::jsonb),
   'acopio_materiales',jsonb_build_object('upsert',jsonb_build_array(material),'delete','[]'::jsonb)
  );
  select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,gen_random_uuid());data=public.load_business_data();
  if not exists(select 1 from jsonb_array_elements(data->'tables'->'pedidos_venta') r where (r->>'numero')::bigint=number and r#>>'{metadata,acopioId}'=acopio and r#>>'{entrega,tipo}'='acopio') then raise exception 'order_link_lost';end if;
  if not exists(select 1 from jsonb_array_elements(data->'tables'->'acopios') r where r->>'id'=acopio and (r->>'pedido_venta_numero')::bigint=number) then raise exception 'acopio_link_lost';end if;
  if (select total_venta from public.acopios where id=acopio)-(select sum(monto) from public.pedido_venta_pagos where pedido_numero=number)<>7000 then raise exception 'balance_wrong';end if;
  stock=stock||jsonb_build_object('cantidad',8);material=material||jsonb_build_object('retirado',4);
  changes=jsonb_build_object(
   'stock_sucursal',jsonb_build_object('upsert',jsonb_build_array(stock),'delete','[]'::jsonb),
   'acopio_materiales',jsonb_build_object('upsert',jsonb_build_array(material),'delete','[]'::jsonb),
   'entregas',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-delivery','cliente_id',client,'sucursal',branch,'acopio_id',acopio,'estado','listo_despacho','fecha_prevista',current_date,'historial','[]'::jsonb)),'delete','[]'::jsonb),
   'entrega_items',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-delivery-item','entrega_id',prefix||'-delivery','codigo',product,'nombre','Material QA acopio','cantidad',4)),'delete','[]'::jsonb)
  );
  select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,gen_random_uuid());
  if (select cantidad from public.stock_sucursal where id=prefix||'-stock')<>8 or (select comprado-retirado from public.acopio_materiales where id=prefix||'-material')<>6 then raise exception 'withdrawal_wrong';end if;
  if exists(select 1 from public.acopio_pagos where acopio_id=acopio) or exists(select 1 from public.cuenta_corriente_movimientos where cliente_id=client) then raise exception 'duplicated_debt';end if;
  result=jsonb_build_object('status','pass','orderAcopioLinkPreserved',true,'pendingBalance',7000,'physicalAfterConversion',12,'physicalAfterWithdrawal',8,'reservedAfterWithdrawal',6,'noDuplicatePaymentsOrCurrentAccount',true);
  raise exception using errcode='P0001',message='QA_EXPECTED_ROLLBACK';
 exception when others then
  if sqlstate<>'P0001' or sqlerrm<>'QA_EXPECTED_ROLLBACK' then result=jsonb_build_object('status','fail','code',sqlstate,'error',sqlerrm);end if;
 end;
 data=public.load_business_data();result=result||jsonb_build_object('businessUnchanged',before_data=data,'revision',data->'revision');perform set_config('qa.order_acopio',result::text,false);
end;
$qa$;
select current_setting('qa.order_acopio')::jsonb as test_result;
