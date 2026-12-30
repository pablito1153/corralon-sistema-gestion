-- Prueba contra las RPCs reales. Todos los datos, usuarios y revisiones se revierten.
-- 21/12/2026 · R11: 0% pasó a ser válido; se rechazan 27% y 5%.
do $qa$
declare owner_id uuid; staff_id uuid=gen_random_uuid(); prefix text='qa-product-vat-'||gen_random_uuid()::text; branch text; client text; low_code text; high_code text; category text; combo text; number bigint; version bigint; before_data jsonb; data jsonb; changes jsonb; product_row jsonb; line_row jsonb; result jsonb; invalid integer=0; rate numeric;
begin
 select id into owner_id from public.perfiles where rol_id='dueno' and activo limit 1;perform set_config('request.jwt.claim.sub',owner_id::text,true);before_data=public.load_business_data();
 branch=prefix||'-branch';client=prefix||'-client';low_code=prefix||'-low';high_code=prefix||'-high';category=prefix||'-category';combo=prefix||'-combo';
 begin
  select coalesce(max(numero),0)+1 into number from public.ventas;
  product_row=jsonb_build_object('codigo',low_code,'nombre','Material IVA 10,5 QA','categoria',category,'unidad','Unidad','costo',10000,'estado','activo','publicado',false,'metadata',jsonb_build_object('ivaPct',10.5));
  changes=jsonb_build_object(
   'sucursales',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',branch,'nombre','Sucursal IVA QA','activa',true)),'delete','[]'::jsonb),
   'categorias',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('nombre',category)),'delete','[]'::jsonb),
   'clientes',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',client,'nombre','Cliente IVA QA','limite_credito',0)),'delete','[]'::jsonb),
   'productos',jsonb_build_object('upsert',jsonb_build_array(product_row,jsonb_build_object('codigo',high_code,'nombre','Material IVA 21 QA','categoria',category,'unidad','Unidad','costo',10000,'estado','activo','publicado',false)),'delete','[]'::jsonb),
   'combos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',combo,'nombre','Combo IVA QA','precio',23150,'precio_pedidos',23150,'activo',true)),'delete','[]'::jsonb),
   'combo_componentes',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-comp-low','combo_id',combo,'codigo',low_code,'cantidad',1),jsonb_build_object('id',prefix||'-comp-high','combo_id',combo,'codigo',high_code,'cantidad',1,'orden',1)),'delete','[]'::jsonb),
   'ventas',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('numero',number,'cliente_id',client,'sucursal',branch,'estado','esperando_cobro','modalidad','retiro','fecha',current_date,'entrega',jsonb_build_object('tipo','retiro','costoEnvio',0))),'delete','[]'::jsonb),
   'venta_items',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-sale-low','venta_numero',number,'codigo',low_code,'nombre','Material IVA 10,5 QA','cantidad',1,'precio',11050,'costo',10000),jsonb_build_object('id',prefix||'-sale-high','venta_numero',number,'codigo',high_code,'nombre','Material IVA 21 QA','cantidad',1,'precio',12100,'costo',10000,'orden',1)),'delete','[]'::jsonb)
  );
  select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,gen_random_uuid());
  if (select (metadata->>'ivaPct')::numeric from public.productos where codigo=high_code)<>21 then raise exception 'default_vat_wrong';end if;
  if (select (metadata->>'ivaPct')::numeric from public.venta_items where id=prefix||'-sale-low')<>10.5 then raise exception 'sale_snapshot_wrong';end if;
  foreach rate in array array[27,5]::numeric[] loop
   begin
    changes=jsonb_build_object('productos',jsonb_build_object('upsert',jsonb_build_array(product_row||jsonb_build_object('metadata',jsonb_build_object('ivaPct',rate))),'delete','[]'::jsonb));
    select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,gen_random_uuid());raise exception 'invalid_rate_was_accepted';
   exception when check_violation then invalid=invalid+1;end;
  end loop;
  -- A seller without monetary permissions submits a combo; the server resolves its VAT weights.
  insert into auth.users(id,email) values(staff_id,prefix||'@example.invalid');insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values(staff_id,'Vendedor IVA QA',prefix||'@example.invalid','vendedor_pos',false,true);insert into public.usuario_sucursales values(staff_id,branch);
  perform set_config('request.jwt.claim.sub',staff_id::text,true);
  changes=jsonb_build_object(
   'ventas',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('numero',number+1,'cliente_id',client,'sucursal',branch,'estado','esperando_cobro','modalidad','retiro','fecha',current_date,'entrega',jsonb_build_object('tipo','retiro','costoEnvio',0))),'delete','[]'::jsonb),
   'venta_items',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-combo-sale','venta_numero',number+1,'nombre','Combo IVA QA','cantidad',1,'precio',0,'costo',0,'es_combo',true,'componentes',jsonb_build_array(jsonb_build_object('codigo',low_code,'cantidad',1),jsonb_build_object('codigo',high_code,'cantidad',1)),'metadata',jsonb_build_object('comboId',combo,'ivaDistribucionPendiente',true))),'delete','[]'::jsonb)
  );
  select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,gen_random_uuid());
  perform set_config('request.jwt.claim.sub',owner_id::text,true);data=public.load_business_data();select value into line_row from jsonb_array_elements(data->'tables'->'venta_items') where value->>'id'=prefix||'-combo-sale';
  if line_row is null or line_row->'metadata'?'ivaDistribucionPendiente' or not(line_row->'metadata'?'ivaDistribucion') or (line_row#>>'{metadata,ivaDistribucion,0,ivaPct}')::numeric<>10.5 or (line_row#>>'{metadata,ivaDistribucion,1,ivaPct}')::numeric<>21 then raise exception 'combo_snapshot_wrong';end if;
  if (select total from public.ventas where numero=number+1)<>23150 then raise exception 'combo_sale_price_wrong';end if;
  -- Changing the product later must not rewrite an existing sale, including a legacy client update.
  changes=jsonb_build_object('productos',jsonb_build_object('upsert',jsonb_build_array(product_row||jsonb_build_object('metadata',jsonb_build_object('ivaPct',21))),'delete','[]'::jsonb));select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,gen_random_uuid());
  changes=jsonb_build_object('venta_items',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-sale-low','venta_numero',number,'codigo',low_code,'nombre','Material IVA 10,5 QA','cantidad',1,'precio',11050,'costo',10000)),'delete','[]'::jsonb));select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,gen_random_uuid());
  if (select (metadata->>'ivaPct')::numeric from public.venta_items where id=prefix||'-sale-low')<>10.5 then raise exception 'historical_rate_changed';end if;
  if invalid<>2 then raise exception 'invalid_rates_not_rejected';end if;
  result=jsonb_build_object('status','pass','default21',true,'saleSnapshot105',true,'invalidRatesRejected',invalid,'sellerComboResolvedByServer',true,'historicalRatePreserved',true);
  raise exception using errcode='P0001',message='QA_EXPECTED_ROLLBACK';
 exception when others then
  if sqlstate<>'P0001' or sqlerrm<>'QA_EXPECTED_ROLLBACK' then result=jsonb_build_object('status','fail','code',sqlstate,'error',sqlerrm);end if;
 end;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);data=public.load_business_data();result=result||jsonb_build_object('businessUnchanged',before_data=data,'revision',data->'revision');perform set_config('qa.product_vat',result::text,false);
end;
$qa$;
select current_setting('qa.product_vat')::jsonb as test_result;
