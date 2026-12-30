-- End-to-end checks against real RPCs. All fixtures, audits and revisions roll back.
do $qa$
declare owner_id uuid; staff_id uuid=gen_random_uuid(); prefix text='qa-ident-'||gen_random_uuid()::text; old_code text; new_code text; other_code text; barcode text; branch text; branch2 text; client text; provider text; category text; number bigint; pv_number bigint; version bigint; request uuid=gen_random_uuid(); before_data jsonb; data jsonb; changes jsonb='{}'; entries jsonb; entry record; product_row jsonb; response jsonb; result jsonb; numeric_before jsonb; rejected integer=0; refs integer=0; old_count integer; old_audit bigint; expected_code text;
begin
 select id into owner_id from public.perfiles where rol_id='dueno' and activo limit 1;perform set_config('request.jwt.claim.sub',owner_id::text,true);before_data=public.load_business_data();
 old_code=prefix||'-old';new_code=prefix||'-new';other_code=prefix||'-other';barcode='000'||replace(gen_random_uuid()::text,'-','');branch=prefix||'-branch';branch2=prefix||'-branch2';client=prefix||'-client';provider=prefix||'-provider';category=prefix||'-category';
 begin
  select coalesce(max(numero),0)+1 into number from public.ventas;select coalesce(max(numero),0)+1 into pv_number from public.pedidos_venta;
  product_row=jsonb_build_object('codigo',old_code,'nombre','Artículo QA','categoria',category,'unidad','Unidad','costo',1000,'estado','activo','publicado',true,'metadata',jsonb_build_object('ivaPct',10.5,'codigoBarras',barcode));
  entries=jsonb_build_object(
   'sucursales',jsonb_build_array(jsonb_build_object('id',branch,'nombre','Sucursal QA','activa',true),jsonb_build_object('id',branch2,'nombre','Otra sucursal QA','activa',true)),
   'categorias',jsonb_build_array(jsonb_build_object('nombre',category)),
   'clientes',jsonb_build_array(jsonb_build_object('id',client,'nombre','Cliente QA','limite_credito',0)),
   'proveedores',jsonb_build_array(jsonb_build_object('id',provider,'nombre','Proveedor QA','activo',true)),
   'productos',jsonb_build_array(product_row,jsonb_build_object('codigo',other_code,'nombre','Otro QA','categoria',category,'unidad','Unidad','costo',500,'estado','activo','metadata',jsonb_build_object('codigoBarras',prefix||'-other-bar'))),
   'stock_sucursal',jsonb_build_array(jsonb_build_object('id','["'||old_code||'","'||branch||'"]','producto_codigo',old_code,'sucursal',branch,'cantidad',42.5),jsonb_build_object('id','["'||old_code||'","'||branch2||'"]','producto_codigo',old_code,'sucursal',branch2,'cantidad',17)),
   'producto_proveedores',jsonb_build_array(jsonb_build_object('id','["'||old_code||'",0]','producto_codigo',old_code,'proveedor_id',provider,'costo',999,'principal',true)),
   'listas_precios',jsonb_build_array(jsonb_build_object('id',prefix||'-list','nombre','Lista QA','margen_pct',0,'overrides',jsonb_build_object(old_code,12345))),
   'combos',jsonb_build_array(jsonb_build_object('id',prefix||'-combo','nombre','Combo QA','activo',true)),
   'combo_componentes',jsonb_build_array(jsonb_build_object('id',prefix||'-component','combo_id',prefix||'-combo','codigo',old_code,'cantidad',2)),
   'ventas',jsonb_build_array(jsonb_build_object('numero',number,'cliente_id',client,'sucursal',branch,'estado','esperando_cobro','modalidad','retiro','fecha',current_date,'encargo',jsonb_build_object('items',jsonb_build_array(jsonb_build_object('codigo',old_code,'cantidad',1))))),
   'venta_items',jsonb_build_array(jsonb_build_object('id',prefix||'-sale','venta_numero',number,'codigo',old_code,'nombre','Artículo QA','cantidad',1,'precio',1105,'costo',1000),jsonb_build_object('id',prefix||'-combo-sale','venta_numero',number,'orden',1,'es_combo',true,'cantidad',1,'precio',2210,'componentes',jsonb_build_array(jsonb_build_object('codigo',old_code,'cantidad',2)),'metadata',jsonb_build_object('comboId',prefix||'-combo','ivaPct',10.5))),
   'pedidos_venta',jsonb_build_array(jsonb_build_object('numero',pv_number,'cliente_id',client,'sucursal',branch2,'etapa','solicitado','fecha',current_date)),
   'pedido_venta_items',jsonb_build_array(jsonb_build_object('id',prefix||'-pv','pedido_numero',pv_number,'codigo',old_code,'cantidad',1,'precio',1105,'costo',1000)),
   'entregas',jsonb_build_array(jsonb_build_object('id',prefix||'-delivery','sucursal',branch,'pedido_numero',number,'estado','pendiente')),
   'entrega_items',jsonb_build_array(jsonb_build_object('id',prefix||'-delivery-item','entrega_id',prefix||'-delivery','codigo',old_code,'cantidad',1)),
   'acopios',jsonb_build_array(jsonb_build_object('id',prefix||'-storage','cliente_id',client,'sucursal',branch,'estado','activo','historial',jsonb_build_array(jsonb_build_object('codigo',old_code,'cantidad',1)))),
   'acopio_materiales',jsonb_build_array(jsonb_build_object('id',prefix||'-storage-item','acopio_id',prefix||'-storage','codigo',old_code,'comprado',5,'retirado',1,'precio',1105)),
   'presupuestos',jsonb_build_array(jsonb_build_object('numero',prefix||'-quote','sucursal',branch,'cliente_id',client,'estado','abierto')),
   'presupuesto_items',jsonb_build_array(jsonb_build_object('id',prefix||'-quote-item','presupuesto_id',prefix||'-quote','codigo',old_code,'cantidad',1,'precio',1105,'costo',1000)),
   'ordenes_compra',jsonb_build_array(jsonb_build_object('id',prefix||'-purchase','numero',999999,'proveedor_id',provider,'sucursal',branch,'estado','pendiente')),
   'orden_compra_items',jsonb_build_array(jsonb_build_object('id',prefix||'-purchase-item','orden_compra_id',prefix||'-purchase','codigo',old_code,'cantidad',5,'costo_unitario',999)),
   'notas_credito',jsonb_build_array(jsonb_build_object('id',prefix||'-credit','pedido_numero',number,'sucursal',branch,'total',1105)),
   'nota_credito_items',jsonb_build_array(jsonb_build_object('id',prefix||'-credit-item','notas_credit_id',prefix||'-credit','codigo',old_code,'cantidad',1,'precio',1105)),
   'intercambios_stock',jsonb_build_array(jsonb_build_object('id',prefix||'-transfer','numero',999999,'codigo',old_code,'cantidad',2,'origen',branch,'destino',branch2,'estado','solicitado')),
   'movimientos_stock',jsonb_build_array(jsonb_build_object('id',prefix||'-movement','codigo',old_code,'sucursal',branch2,'tipo','ingreso','cantidad',7,'observacion',old_code)),
   'historial_precios',jsonb_build_array(jsonb_build_object('id',prefix||'-history','fecha',current_date,'productos',1,'metadata',jsonb_build_object('detalles',jsonb_build_array(jsonb_build_object('codigo',old_code,'nombre',old_code,'cambios',jsonb_build_array(jsonb_build_object('tipo','precio','precioAnterior',1000,'precioNuevo',1105))))))),
   'movimientos_caja',jsonb_build_array(jsonb_build_object('id',prefix||'-toba','pedido_numero',number,'sucursal',branch,'monto',1105,'recargo',100,'metadata',jsonb_build_object('toba',jsonb_build_object('version',1,'productos',jsonb_build_array(jsonb_build_object('codigo',old_code,'costoUnitario',999,'precioConInteres',12345))))))
  );
  for entry in select * from jsonb_each(entries) loop changes=changes||jsonb_build_object(entry.key,jsonb_build_object('upsert',entry.value,'delete','[]'::jsonb));end loop;
  select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,gen_random_uuid());
  select jsonb_build_object('sale',total,'items',(select jsonb_agg(jsonb_build_object('id',id,'precio',precio,'costo',costo,'cantidad',cantidad,'iva',metadata->'ivaPct') order by id) from public.venta_items where venta_numero=number)) into numeric_before from public.ventas where numero=number;
  -- Duplicates and malformed identifiers must fail even through a direct RPC call.
  foreach expected_code in array array[other_code,prefix||'-other-bar'] loop
   begin
    select revision into version from public.business_revision where id;perform public.commit_product_code_change('{}',version,gen_random_uuid(),old_code,expected_code);raise exception 'duplicate_accepted';
   exception when unique_violation then rejected=rejected+1;end;
  end loop;
  begin
   changes=jsonb_build_object('productos',jsonb_build_object('upsert',jsonb_build_array(product_row||jsonb_build_object('metadata',jsonb_build_object('codigoBarras',prefix||'-other-bar'))),'delete','[]'::jsonb));select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,gen_random_uuid());raise exception 'duplicate_barcode_accepted';
  exception when unique_violation then rejected=rejected+1;end;
  begin
   changes=jsonb_build_object('productos',jsonb_build_object('upsert',jsonb_build_array(product_row||jsonb_build_object('metadata',jsonb_build_object('codigoBarras',1234567890))),'delete','[]'::jsonb));select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,gen_random_uuid());raise exception 'numeric_barcode_accepted';
  exception when invalid_parameter_value then rejected=rejected+1;end;
  -- Row and global revision checks protect a rename against another session.
  begin
   select revision into version from public.business_revision where id;perform public.commit_product_code_change('{}',version-1,gen_random_uuid(),old_code,new_code);raise exception 'stale_rename_accepted';
  exception when serialization_failure then rejected=rejected+1;end;
  insert into auth.users(id,email) values(staff_id,prefix||'@example.invalid');insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values(staff_id,'Vendedor QA',prefix||'@example.invalid','vendedor_pos',false,true);insert into public.usuario_sucursales values(staff_id,branch);
  perform set_config('request.jwt.claim.sub',staff_id::text,true);
  begin
   select revision into version from public.business_revision where id;perform public.commit_product_code_change('{}',version,gen_random_uuid(),old_code,new_code);raise exception 'unauthorized_rename_accepted';
  exception when insufficient_privilege then rejected=rejected+1;end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  -- Real rename and simultaneous form edit, one receipt and one revision.
  changes=jsonb_build_object('productos',jsonb_build_object('upsert',jsonb_build_array(product_row||jsonb_build_object('nombre','Artículo QA editado')),'delete','[]'::jsonb));select revision into version from public.business_revision where id;
  response=public.commit_product_code_change(changes,version,request,old_code,new_code);
  if response->>'revision'<>(version+1)::text or not(response?'snapshot') then raise exception 'rename_response_wrong';end if;
  if exists(select 1 from public.productos where codigo=old_code) or (select nombre from public.productos where codigo=new_code)<>'Artículo QA editado' or (select metadata->>'codigoBarras' from public.productos where codigo=new_code)<>barcode then raise exception 'identifiers_not_saved';end if;
  for entry in select c.table_name,c.column_name from information_schema.columns c join business_internal.models m on m.table_name=c.table_name where c.table_schema='public' and c.column_name in('codigo','producto_codigo') loop
   execute format('select count(*) from public.%I where %I=$1',entry.table_name,entry.column_name) into old_count using old_code;if old_count<>0 then raise exception 'old_reference_in_%',entry.table_name;end if;refs=refs+1;
  end loop;
  if (select cantidad from public.stock_sucursal where producto_codigo=new_code and sucursal=branch)<>42.5 or (select cantidad from public.stock_sucursal where producto_codigo=new_code and sucursal=branch2)<>17 then raise exception 'stock_changed';end if;
  if not exists(select 1 from public.stock_sucursal where id='["'||new_code||'","'||branch||'"]') or not exists(select 1 from public.producto_proveedores where id='["'||new_code||'",0]') then raise exception 'derived_keys_wrong';end if;
  if (select overrides->>new_code from public.listas_precios where id=prefix||'-list')<>'12345' or (select overrides?old_code from public.listas_precios where id=prefix||'-list') then raise exception 'manual_price_lost';end if;
  if (select componentes->0->>'codigo' from public.venta_items where id=prefix||'-combo-sale')<>new_code or (select encargo#>>'{items,0,codigo}' from public.ventas where numero=number)<>new_code or (select metadata#>>'{toba,productos,0,codigo}' from public.movimientos_caja where id=prefix||'-toba')<>new_code or (select historial->0->>'codigo' from public.acopios where id=prefix||'-storage')<>new_code or (select metadata#>>'{detalles,0,codigo}' from public.historial_precios where id=prefix||'-history')<>new_code then raise exception 'nested_references_lost';end if;
  if (select metadata#>>'{detalles,0,nombre}' from public.historial_precios where id=prefix||'-history')<>old_code or (select observacion from public.movimientos_stock where id=prefix||'-movement')<>old_code then raise exception 'free_text_changed';end if;
  select jsonb_build_object('sale',total,'items',(select jsonb_agg(jsonb_build_object('id',id,'precio',precio,'costo',costo,'cantidad',cantidad,'iva',metadata->'ivaPct') order by id) from public.venta_items where venta_numero=number)) into data from public.ventas where numero=number;
  if data<>numeric_before then raise exception 'financial_values_changed';end if;
  if (select count(*) from public.catalog_products where codigo in(old_code,new_code))<>1 or not exists(select 1 from public.catalog_products where codigo=new_code and visible) then raise exception 'catalog_duplicated_or_lost';end if;
  if not exists(select 1 from public.auditoria where tabla='productos' and operacion='UPDATE' and antes->>'codigo'=old_code and despues->>'codigo'=new_code) then raise exception 'rename_not_audited';end if;
  -- Retry a lost acknowledgement: do not apply or audit a second time.
  select count(*) into old_audit from public.auditoria;response=public.commit_product_code_change(changes,version,request,old_code,new_code);
  if (select revision from public.business_revision where id)<>version+1 or (select count(*) from public.auditoria)<>old_audit then raise exception 'retry_applied_twice';end if;
  if rejected<>6 then raise exception 'rejection_checks_missing_%',rejected;end if;
  result=jsonb_build_object('status','pass','referenceColumnsChecked',refs,'rejectedInvalidOperations',rejected,'stockPricesVatPreserved',true,'nestedReferencesPreserved',true,'catalogSingleProduct',true,'auditPreserved',true,'retryIdempotent',true);
  raise exception using errcode='P0001',message='QA_EXPECTED_ROLLBACK';
 exception when others then
  if sqlstate<>'P0001' or sqlerrm<>'QA_EXPECTED_ROLLBACK' then result=jsonb_build_object('status','fail','code',sqlstate,'error',sqlerrm);end if;
 end;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);data=public.load_business_data();result=result||jsonb_build_object('businessUnchanged',before_data=data,'revision',data->'revision');perform set_config('qa.product_identifiers',result::text,false);
end;
$qa$;
select current_setting('qa.product_identifiers')::jsonb as test_result;
