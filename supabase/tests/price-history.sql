-- Verifica la persistencia y los permisos existentes; todos los datos de QA se revierten.
do $qa$
declare owner_id uuid; viewer_id uuid=gen_random_uuid(); hidden_id uuid=gen_random_uuid(); prefix text='qa-price-history-'||gen_random_uuid()::text;
 branch text; product text; category text; history_id text; version bigint; request uuid=gen_random_uuid(); before_data jsonb; data jsonb; changes jsonb; metadata jsonb; row_data jsonb; result jsonb;
begin
 select id into owner_id from public.perfiles where rol_id='dueno' and activo limit 1;if owner_id is null then raise exception 'missing_owner';end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);before_data=public.load_business_data();branch=prefix||'-branch';product=prefix||'-product';category=prefix||'-category';history_id=prefix||'-history';
 begin
  changes=jsonb_build_object(
   'sucursales',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',branch,'nombre','Sucursal QA historial','activa',true)),'delete','[]'::jsonb),
   'categorias',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('nombre',category)),'delete','[]'::jsonb),
   'productos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('codigo',product,'nombre','Producto QA historial','categoria',category,'unidad','Unidad','costo',10000,'estado','activo','publicado',false)),'delete','[]'::jsonb)
  );
  select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,gen_random_uuid());
  metadata=jsonb_build_object('hora','15:30','registradoEn',now(),'usuarioId',owner_id,'origen','Edición de artículo','detalles',jsonb_build_array(jsonb_build_object('codigo',product,'nombre','Producto QA historial','categoria',category,'cambios',jsonb_build_array(
   jsonb_build_object('tipo','costo','nombre','Costo del artículo','costoAnterior',10000,'costoNuevo',12000),
   jsonb_build_object('tipo','precio','listaId','pos','nombre','Mostrador','precioAnterior',12000,'precioNuevo',14400),
   jsonb_build_object('tipo','precio','listaId','pedidos','nombre','Ventas por pedidos','precioAnterior',15000,'precioNuevo',18000)
  ))));
  changes=jsonb_build_object(
   'productos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('codigo',product,'nombre','Producto QA historial','categoria',category,'unidad','Unidad','costo',12000,'estado','activo','publicado',false)),'delete','[]'::jsonb),
   'historial_precios',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',history_id,'fecha',current_date,'categoria',category,'usuario','Propietario QA','productos',1,'metadata',metadata)),'delete','[]'::jsonb)
  );
  select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,request);perform public.commit_business_changes(changes,version,request);
  data=public.load_business_data();select value into row_data from jsonb_array_elements(data->'tables'->'historial_precios') where value->>'id'=history_id;
  if row_data->'metadata' is distinct from metadata then raise exception 'history_metadata_not_preserved';end if;
  if (select count(*) from public.historial_precios where id=history_id)<>1 then raise exception 'history_duplicated';end if;
  if (select costo from public.productos where codigo=product)<>12000 then raise exception 'product_not_saved_with_history';end if;
  insert into auth.users(id,email) values(viewer_id,prefix||'-viewer@example.invalid'),(hidden_id,prefix||'-hidden@example.invalid');
  insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values(viewer_id,'QA precios sin costos',prefix||'-viewer@example.invalid','administrativo',false,true),(hidden_id,'QA sin importes',prefix||'-hidden@example.invalid','despacho',false,true);
  insert into public.usuario_sucursales values(viewer_id,branch),(hidden_id,branch);
  perform set_config('request.jwt.claim.sub',viewer_id::text,true);data=public.load_business_data();select value into row_data from jsonb_array_elements(data->'tables'->'historial_precios') where value->>'id'=history_id;
  if public.business_can('verCostos') or not public.business_can('verPrecios') then raise exception 'invalid_price_only_role';end if;
  if row_data is null or (row_data#>>'{metadata,detalles,0,cambios,0,costoAnterior}')::numeric<>0 or (row_data#>>'{metadata,detalles,0,cambios,0,costoNuevo}')::numeric<>0 or (row_data#>>'{metadata,detalles,0,cambios,1,precioNuevo}')::numeric<>14400 then raise exception 'cost_redaction_wrong';end if;
  perform set_config('request.jwt.claim.sub',hidden_id::text,true);data=public.load_business_data();select value into row_data from jsonb_array_elements(data->'tables'->'historial_precios') where value->>'id'=history_id;
  if public.business_can('verPrecios') or public.business_can('verMontos') or public.business_can('verCostos') then raise exception 'invalid_no_money_role';end if;
  if row_data is null or (row_data#>>'{metadata,detalles,0,cambios,1,precioAnterior}')::numeric<>0 or (row_data#>>'{metadata,detalles,0,cambios,1,precioNuevo}')::numeric<>0 then raise exception 'price_redaction_wrong';end if;
  result=jsonb_build_object('status','pass','historyRoundtrip',true,'productAndHistorySavedTogether',true,'retryDidNotDuplicate',true,'existingCostPermissionsPreserved',true,'existingMoneyPermissionsPreserved',true);
  raise exception using errcode='P0001',message='QA_EXPECTED_ROLLBACK';
 exception when others then
  if sqlstate<>'P0001' or sqlerrm<>'QA_EXPECTED_ROLLBACK' then result=jsonb_build_object('status','fail','code',sqlstate,'error',sqlerrm);end if;
 end;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);data=public.load_business_data();result=result||jsonb_build_object('businessUnchanged',before_data=data,'revision',data->'revision');perform set_config('qa.price_history',result::text,false);
end;
$qa$;
select current_setting('qa.price_history')::jsonb as test_result;
