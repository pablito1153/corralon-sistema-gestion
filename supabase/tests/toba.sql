-- Exercise TOBA metadata through the real commit/load RPCs; all fixtures roll back.
do $qa$
declare owner_id uuid; prefix text='qa-toba-'||gen_random_uuid()::text; branch_id text; provider_id text; client_id text; product_code text; category_name text; sale_number bigint; version bigint; before_data jsonb; data jsonb; row_data jsonb; changes jsonb; result jsonb; snapshot jsonb;
begin
 select id into owner_id from public.perfiles where rol_id='dueno' and activo limit 1;
 if owner_id is null then raise exception 'missing_owner';end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);before_data=public.load_business_data();
 branch_id=prefix||'-branch';provider_id=prefix||'-provider';client_id=prefix||'-client';product_code=prefix||'-product';category_name=prefix||'-category';
 begin
  select coalesce(max(numero),0)+1 into sale_number from public.ventas;
  snapshot=jsonb_build_object('version',1,'tarjeta','TOBA','tipo','Crédito','cuotas',3,'proveedorId',provider_id,'origenPrecio','manual','totalVenta',100000,'productos',jsonb_build_array(jsonb_build_object('codigo',product_code,'nombre','Material TOBA QA','cantidad',2,'costoUnitario',30000,'precioBase',50000,'precioConInteres',65000,'proveedorToba',true)));
  changes=jsonb_build_object(
   'sucursales',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',branch_id,'nombre','Sucursal QA TOBA','activa',true)),'delete','[]'::jsonb),
   'proveedores',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',provider_id,'nombre','TOBA QA')),'delete','[]'::jsonb),
   'categorias',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('nombre',category_name)),'delete','[]'::jsonb),
   'clientes',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',client_id,'nombre','Cliente QA TOBA','limite_credito',0)),'delete','[]'::jsonb),
   'productos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('codigo',product_code,'nombre','Material TOBA QA','categoria',category_name,'unidad','Unidad','costo',30000,'estado','activo','publicado',false)),'delete','[]'::jsonb),
   'producto_proveedores',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-relation','producto_codigo',product_code,'proveedor_id',provider_id,'costo',30000,'principal',true)),'delete','[]'::jsonb),
   'listas_precios',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-list','nombre','TOBA QA manual','margen_pct',0,'overrides',jsonb_build_object(product_code,65000),'metadata',jsonb_build_object('proveedorId',provider_id,'criterioGanancia','interes'))),'delete','[]'::jsonb),
   'ventas',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('numero',sale_number,'cliente_id',client_id,'sucursal',branch_id,'subtotal',100000,'total',100000,'descuento',0,'estado','pagado','modalidad','retiro','fecha',current_date,'entrega',jsonb_build_object('tipo','retiro','costoEnvio',0))),'delete','[]'::jsonb),
   'venta_items',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-item','venta_numero',sale_number,'codigo',product_code,'nombre','Material TOBA QA','cantidad',2,'precio',50000,'costo',30000)),'delete','[]'::jsonb),
   'venta_pagos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-payment','venta_numero',sale_number,'medio','Tarjeta','monto',100000,'recargo',40000,'plan_id','qa-toba-plan','cupon','QA-TOBA','metadata',jsonb_build_object('toba',snapshot,'tobaTotal',140000))),'delete','[]'::jsonb),
   'movimientos_caja',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-cash','pedido_numero',sale_number,'tipo','venta','canal','pos','sucursal',branch_id,'medio_pago','Tarjeta','monto',100000,'recargo',40000,'plan_id','qa-toba-plan','cupon','QA-TOBA','fecha',current_date,'metadata',jsonb_build_object('toba',snapshot))),'delete','[]'::jsonb),
   'movimientos_proveedor',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-supplier-payment','proveedor_id',provider_id,'tipo','pago','fecha',current_date,'total',20000,'medio','Transferencia','metadata',jsonb_build_object('sucursal',branch_id))),'delete','[]'::jsonb)
  );
  select revision into version from public.business_revision where id;
  perform public.commit_business_changes(changes,version,gen_random_uuid());data=public.load_business_data();
  select value into row_data from jsonb_array_elements(data->'tables'->'movimientos_caja') where value->>'id'=prefix||'-cash';
  if (row_data->>'monto')::numeric<>100000 or (row_data->>'recargo')::numeric<>40000 or row_data#>'{metadata,toba}'<>snapshot then raise exception 'cash_snapshot_roundtrip_failed';end if;
  select value into row_data from jsonb_array_elements(data->'tables'->'listas_precios') where value->>'id'=prefix||'-list';
  if (row_data->'overrides'->>product_code)::numeric<>65000 or row_data#>>'{metadata,criterioGanancia}'<>'interes' then raise exception 'manual_list_roundtrip_failed';end if;
  select value into row_data from jsonb_array_elements(data->'tables'->'movimientos_proveedor') where value->>'id'=prefix||'-supplier-payment';
  if (row_data->>'total')::numeric<>20000 or row_data#>>'{metadata,sucursal}'<>branch_id then raise exception 'supplier_payment_roundtrip_failed';end if;
  if (business_internal.redact_costs(snapshot)#>>'{productos,0,costoUnitario}')::numeric<>0 then raise exception 'cost_redaction_failed';end if;
  result=jsonb_build_object('status','pass','collected',140000,'paid',20000,'interest',40000,'snapshotPreserved',true,'manualListPreserved',true,'branchPreserved',true,'costRedactionPassed',true);
  raise exception using errcode='P0001',message='QA_EXPECTED_ROLLBACK';
 exception when others then
  if sqlstate<>'P0001' or sqlerrm<>'QA_EXPECTED_ROLLBACK' then result=jsonb_build_object('status','fail','code',sqlstate,'error',sqlerrm);end if;
 end;
 data=public.load_business_data();result=result||jsonb_build_object('businessUnchanged',before_data=data,'revision',data->'revision');
 perform set_config('qa.toba',result::text,false);
end;
$qa$;
select current_setting('qa.toba')::jsonb as test_result;
