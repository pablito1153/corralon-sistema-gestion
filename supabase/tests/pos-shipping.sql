-- Temporary owner/staff fixtures verify POS freight visibility without exposing product money.
do $qa$
declare owner_id uuid; staff_id uuid=gen_random_uuid(); prefix text='qa-shipping-'||gen_random_uuid()::text;
branch_id text; client_id text; product_code text; category_name text; zone_id text; quote_id text;
sale_number bigint; version bigint; response jsonb; data jsonb; row_data jsonb; changes jsonb; before_data jsonb; result jsonb;
begin
 select id into owner_id from public.perfiles where rol_id='dueno' and activo limit 1;
 if owner_id is null then raise exception 'missing_owner';end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 before_data=public.load_business_data();
 branch_id=prefix||'-branch';client_id=prefix||'-client';product_code=prefix||'-product';category_name=prefix||'-category';zone_id=prefix||'-zone';quote_id=prefix||'-quote';
 begin
  update public.configuracion_empresa set flete=jsonb_set(coalesce(flete,'{}'),'{precioKmRural}','2000') where id='empresa';
  select coalesce(max(numero),0)+1 into sale_number from public.ventas;
  changes=jsonb_build_object(
   'sucursales',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',branch_id,'nombre','Sucursal QA flete','activa',true)),'delete','[]'::jsonb),
   'categorias',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('nombre',category_name)),'delete','[]'::jsonb),
   'zonas_entrega',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',zone_id,'nombre','Zona QA flete','flete_fijo',5000,'rural',false)),'delete','[]'::jsonb),
   'clientes',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',client_id,'nombre','Cliente QA flete','zona_id',zone_id,'limite_credito',0)),'delete','[]'::jsonb),
   'productos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('codigo',product_code,'nombre','Material QA flete','categoria',category_name,'unidad','Unidad','costo',1250,'estado','activo','publicado',false)),'delete','[]'::jsonb),
   'ventas',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('numero',sale_number,'cliente_id',client_id,'sucursal',branch_id,'estado','esperando_cobro','modalidad','reparto','fecha',current_date,'entrega',jsonb_build_object('tipo','envio','zonaId',zone_id,'fleteModo','fijo','costoEnvio',7200,'km',0,'precioKm',0))),'delete','[]'::jsonb),
   'venta_items',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-line','venta_numero',sale_number,'codigo',product_code,'nombre','Material QA flete','cantidad',1,'precio',2000,'costo',1250)),'delete','[]'::jsonb),
   'presupuestos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('numero',quote_id,'cliente_id',client_id,'sucursal',branch_id,'fecha',current_date,'fecha_vencimiento',current_date+7,'estado','vigente','metadata',jsonb_build_object('entrega',jsonb_build_object('tipo','envio','zonaId',zone_id,'fleteModo','rural','km',12.5,'precioKm',2000,'costoEnvio',25000)))),'delete','[]'::jsonb),
   'presupuesto_items',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-quote-line','presupuesto_id',quote_id,'codigo',product_code,'nombre','Material QA flete','cantidad',1,'precio',2000,'metadata',jsonb_build_object('costo',1250))),'delete','[]'::jsonb));
  select revision into version from public.business_revision where id;
  response=public.commit_business_changes(changes,version,gen_random_uuid());
  insert into auth.users(id,email) values(staff_id,prefix||'@example.invalid');
  insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values(staff_id,'Vendedor QA flete',prefix||'@example.invalid','vendedor_pos',false,true);
  insert into public.usuario_sucursales values(staff_id,branch_id);
  perform set_config('request.jwt.claim.sub',staff_id::text,true);
  data=public.load_business_data();
  if public.business_can('verCostos') or public.business_can('verMontos') or public.business_can('verPrecios') then raise exception 'invalid_test_role';end if;
  select value into row_data from jsonb_array_elements(data->'tables'->'configuracion_empresa');
  if (row_data#>>'{flete,precioKmRural}')::numeric<>2000 then raise exception 'rural_tariff_hidden';end if;
  select value into row_data from jsonb_array_elements(data->'tables'->'ventas') where (value->>'numero')::bigint=sale_number;
  if (row_data#>>'{entrega,costoEnvio}')::numeric<>7200 or (row_data->>'total')::numeric<>0 then raise exception 'manual_quote_or_redaction_wrong';end if;
  select value into row_data from jsonb_array_elements(data->'tables'->'presupuestos') where value->>'numero'=quote_id;
  if (row_data#>>'{metadata,entrega,costoEnvio}')::numeric<>25000 or (row_data#>>'{metadata,entrega,precioKm}')::numeric<>2000 then raise exception 'stored_rural_quote_hidden';end if;
  select value into row_data from jsonb_array_elements(data->'tables'->'productos') where value->>'codigo'=product_code;
  if (row_data->>'costo')::numeric<>0 or (row_data->>'precio_pos')::numeric<>0 then raise exception 'product_money_leaked';end if;
  if exists(select 1 from jsonb_array_elements(data->'tables'->'presupuesto_items') p where p->>'presupuesto_id'=quote_id and ((p->>'precio')::numeric<>0 or (p#>>'{metadata,costo}')::numeric<>0)) then raise exception 'quote_product_money_leaked';end if;

  -- The actual restricted seller can submit a rural quote; product prices are normalized by the server.
  set constraints all deferred;
  changes=jsonb_build_object(
   'ventas',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('numero',sale_number+1,'cliente_id',client_id,'sucursal',branch_id,'estado','esperando_cobro','modalidad','reparto','fecha',current_date,'entrega',jsonb_build_object('tipo','envio','zonaId',zone_id,'fleteModo','rural','km',12.5,'precioKm',2000,'costoEnvio',25000))),'delete','[]'::jsonb),
   'venta_items',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-rural-line','venta_numero',sale_number+1,'codigo',product_code,'nombre','Material QA flete','cantidad',1,'precio',0,'costo',0)),'delete','[]'::jsonb));
  select revision into version from public.business_revision where id;
  response=public.commit_business_changes(changes,version,gen_random_uuid());
  if (select total from public.ventas where numero=sale_number+1)<>(select precio+25000 from public.venta_items where id=prefix||'-rural-line') then raise exception 'shipping_not_added_to_server_total';end if;
  data=public.load_business_data();
  select value into row_data from jsonb_array_elements(data->'tables'->'ventas') where (value->>'numero')::bigint=sale_number+1;
  if (row_data#>>'{entrega,costoEnvio}')::numeric<>25000 or (row_data->>'total')::numeric<>0 then raise exception 'rural_roundtrip_wrong';end if;
  result=jsonb_build_object('status','pass','rural_tariff',2000,'manual_shipping',7200,'rural_shipping',25000,'product_money_hidden',true,'seller_write_passed',true,'budget_shipping_preserved',true);
  raise exception using errcode='P0001',message='QA_EXPECTED_ROLLBACK';
 exception when others then
  if sqlstate<>'P0001' or sqlerrm<>'QA_EXPECTED_ROLLBACK' then result=jsonb_build_object('status','fail','code',sqlstate,'error',sqlerrm);end if;
 end;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);
 data=public.load_business_data();
 result=result||jsonb_build_object('businessUnchanged',before_data=data,'revision',data->'revision');
 perform set_config('qa.pos_shipping',result::text,false);
end;
$qa$;
select current_setting('qa.pos_shipping')::jsonb as test_result;
