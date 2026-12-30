-- The real RPCs preserve a fixed COD deadline across partial and late receipts.
-- Fixtures and audit/revision writes are rolled back together.
do $qa$
declare owner_id uuid; prefix text='qa-contra-due-'||gen_random_uuid()::text; branch_id text; client_id text; product_code text; category_name text; sale_number bigint; version bigint; before_data jsonb; data jsonb; row_data jsonb; changes jsonb; result jsonb; deadline jsonb; sale_row jsonb;
begin
 select id into owner_id from public.perfiles where rol_id='dueno' and activo limit 1;
 if owner_id is null then raise exception 'missing_owner';end if;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);before_data=public.load_business_data();
 branch_id=prefix||'-branch';client_id=prefix||'-client';product_code=prefix||'-product';category_name=prefix||'-category';
 begin
  select coalesce(max(numero),0)+1 into sale_number from public.ventas;
  deadline=jsonb_build_object('sinCuentaCorriente',true,'fechaOrigen',to_char(current_date-3,'YYYY-MM-DD'),'fechaVencimiento',to_char(current_date-1,'YYYY-MM-DD'));
  sale_row=jsonb_build_object('numero',sale_number,'cliente_id',client_id,'sucursal',branch_id,'subtotal',100000,'total',100000,'descuento',0,'estado','pendiente_pago','modalidad','reparto','fecha',current_date-3,'fecha_cobro',current_date-3,'entrega',jsonb_build_object('tipo','envio','contrarrembolso',true,'costoEnvio',0),'metadata',jsonb_build_object('cobroDomicilio',deadline,'fechaDespacho',to_char(current_date-3,'DD/MM/YYYY')));
  changes=jsonb_build_object(
   'sucursales',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',branch_id,'nombre','Sucursal QA plazo','activa',true)),'delete','[]'::jsonb),
   'categorias',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('nombre',category_name)),'delete','[]'::jsonb),
   'clientes',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',client_id,'nombre','Cliente QA sin cuenta corriente','limite_credito',0)),'delete','[]'::jsonb),
   'productos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('codigo',product_code,'nombre','Material QA plazo','categoria',category_name,'unidad','Unidad','costo',100000,'estado','activo','publicado',false)),'delete','[]'::jsonb),
   'stock_sucursal',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-stock','producto_codigo',product_code,'sucursal',branch_id,'cantidad',19)),'delete','[]'::jsonb),
   'ventas',jsonb_build_object('upsert',jsonb_build_array(sale_row),'delete','[]'::jsonb),
   'venta_items',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-item','venta_numero',sale_number,'codigo',product_code,'nombre','Material QA plazo','cantidad',1,'precio',100000,'costo',100000)),'delete','[]'::jsonb),
   'venta_pagos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-payment-1','venta_numero',sale_number,'medio','Efectivo','monto',40000,'metadata',jsonb_build_object('fecha',to_char(current_date-3,'DD/MM/YYYY')))),'delete','[]'::jsonb),
   'movimientos_caja',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-cash-1','pedido_numero',sale_number,'tipo','venta','canal','pos','sucursal',branch_id,'medio_pago','Efectivo','monto',40000,'fecha',current_date-3)),'delete','[]'::jsonb)
  );
  select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,gen_random_uuid());data=public.load_business_data();
  select value into row_data from jsonb_array_elements(data->'tables'->'ventas') where (value->>'numero')::bigint=sale_number;
  if row_data#>'{metadata,cobroDomicilio}'<>deadline or row_data->>'estado'<>'pendiente_pago' then raise exception 'partial_deadline_not_preserved';end if;
  sale_row=sale_row||jsonb_build_object('estado','pagado','fecha_cobro',current_date);
  changes=jsonb_build_object(
   'ventas',jsonb_build_object('upsert',jsonb_build_array(sale_row),'delete','[]'::jsonb),
   'venta_pagos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-payment-2','venta_numero',sale_number,'orden',1,'medio','Efectivo','monto',60000,'metadata',jsonb_build_object('fecha',to_char(current_date,'DD/MM/YYYY')))),'delete','[]'::jsonb),
   'movimientos_caja',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',prefix||'-cash-2','pedido_numero',sale_number,'tipo','venta','canal','pos','sucursal',branch_id,'medio_pago','Efectivo','monto',60000,'fecha',current_date)),'delete','[]'::jsonb)
  );
  select revision into version from public.business_revision where id;perform public.commit_business_changes(changes,version,gen_random_uuid());data=public.load_business_data();
  select value into row_data from jsonb_array_elements(data->'tables'->'ventas') where (value->>'numero')::bigint=sale_number;
  if row_data#>'{metadata,cobroDomicilio}'<>deadline or row_data->>'estado'<>'pagado' then raise exception 'late_receipt_reset_deadline';end if;
  if (select count(*) from public.venta_pagos where venta_numero=sale_number)<>2 or (select sum(monto) from public.venta_pagos where venta_numero=sale_number)<>100000 then raise exception 'receipts_wrong';end if;
  if (select fecha from public.movimientos_caja where id=prefix||'-cash-2')<>current_date then raise exception 'late_cash_date_wrong';end if;
  if (select cantidad from public.stock_sucursal where id=prefix||'-stock')<>19 then raise exception 'stock_changed_twice';end if;
  if exists(select 1 from public.cuenta_corriente_movimientos where cliente_id=client_id) then raise exception 'unwanted_current_account_debt';end if;
  result=jsonb_build_object('status','pass','fixedDeadlinePreserved',true,'partialPaid',40000,'latePaid',60000,'lateReceiptHasCurrentDate',true,'currentAccountUntouched',true,'stockUnchangedByLateReceipt',true);
  raise exception using errcode='P0001',message='QA_EXPECTED_ROLLBACK';
 exception when others then
  if sqlstate<>'P0001' or sqlerrm<>'QA_EXPECTED_ROLLBACK' then result=jsonb_build_object('status','fail','code',sqlstate,'error',sqlerrm);end if;
 end;
 data=public.load_business_data();result=result||jsonb_build_object('businessUnchanged',before_data=data,'revision',data->'revision');perform set_config('qa.contra_due',result::text,false);
end;
$qa$;
select current_setting('qa.contra_due')::jsonb as test_result;
