alter table public.productos alter column nombre set not null,alter column categoria set not null,alter column unidad set not null,alter column costo set not null,alter column stock_minimo set not null;
alter table public.productos add check(length(trim(nombre)) between 1 and 300),add check(length(codigo) between 1 and 80);
alter table public.stock_sucursal alter column cantidad set not null;
alter table public.venta_items alter column cantidad set not null;
alter table public.venta_items add check(cantidad>0),add check(precio>=0),add check(costo>=0);
alter table public.pedido_venta_items add check(cantidad>0),add check(precio>=0);
alter table public.orden_compra_items add check(cantidad>0),add check(cantidad_recibida between 0 and cantidad),add check(costo_unitario>=0);
alter table public.acopio_materiales add check(comprado>=0),add check(retirado between 0 and comprado);
alter table public.venta_pagos add check(monto>=0);
alter table public.pedido_venta_pagos add check(monto>=0);
alter table public.clientes add check(limite_credito>=0);

create or replace function business_internal.product_price(product public.productos,channel text) returns numeric language sql stable security definer set search_path='' as $$
 select coalesce(nullif((l.overrides->>(product).codigo)::numeric,0),round(((product).costo*(1+coalesce(l.margen_pct,0)/100))/10)*10) from public.listas_precios l where l.id=channel;
$$;

create function business_internal.product_tiers(product public.productos) returns jsonb language sql stable security definer set search_path='' as $$
 select case when coalesce((select descuentos_activos from public.configuracion_empresa where id='empresa'),false) then coalesce((select jsonb_agg(jsonb_build_object('desde',t.desde,'pos',least(business_internal.product_price(product,'pos'),round(((product).costo*(1+t.margen_pct/100))/10)*10),'pedidos',least(business_internal.product_price(product,'pedidos'),round(((product).costo*(1+t.margen_pct/100))/10)*10))) from public.descuentos_cantidad t),'[]') else '[]' end;
$$;

create function business_internal.redact_costs(value jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare result jsonb;entry record;
begin
 if jsonb_typeof(value)='array' then select coalesce(jsonb_agg(business_internal.redact_costs(v)),'[]') into result from jsonb_array_elements(value) v;return result;end if;
 if jsonb_typeof(value)<>'object' then return value;end if;
 result='{}';for entry in select * from jsonb_each(value) loop result=result||jsonb_build_object(entry.key,case when entry.key ~* '(costo|ganancia|margen)' and jsonb_typeof(entry.value)='number' then '0'::jsonb else business_internal.redact_costs(entry.value) end);end loop;return result;
end; $$;

create function business_internal.normalize_sales(changes jsonb) returns void language plpgsql security definer set search_path='' as $$
declare sale_number bigint;sale public.ventas;line public.venta_items;product public.productos;combo public.combos;base_price numeric;tier_price numeric;subtotal_value numeric;discount_value numeric;shipping numeric;
begin
 for sale_number in select distinct n from (
  select (v->>'numero')::bigint n from jsonb_array_elements(coalesce(changes->'ventas'->'upsert','[]')) v
  union select (v->>'venta_numero')::bigint from jsonb_array_elements(coalesce(changes->'venta_items'->'upsert','[]')) v
 ) affected where n is not null loop
  select * into sale from public.ventas where numero=sale_number;
  if not public.business_can('cajaPos') and sale.estado not in('esperando_cobro','cancelado') then raise exception 'Tu rol no puede cobrar ni facturar una venta.' using errcode='42501';end if;
  if not public.business_can('descuentoManual') and coalesce(sale.descuento_pct,0)<>0 then raise exception 'Tu rol no puede aplicar descuentos manuales.' using errcode='42501';end if;
  if sale.estado in('pagado','pendiente_pago') then continue;end if;
  for line in select * from public.venta_items where venta_numero=sale_number loop
   if not public.business_can('verCostos') then
    if line.es_combo then
     select * into combo from public.combos where id=line.codigo;
     if combo.id is null then raise exception 'Combo inválido.';end if;
     base_price=combo.precio;
     select coalesce(sum(c.cantidad*p.costo),0) into line.costo from public.combo_componentes c join public.productos p on p.codigo=c.codigo where c.combo_id=combo.id;
    else
     select * into product from public.productos where codigo=line.codigo and estado='activo';if product.codigo is null then raise exception 'El producto ya no está activo.';end if;
     base_price=business_internal.product_price(product,'pos');line.costo=product.costo;
     if coalesce((select descuentos_activos from public.configuracion_empresa where id='empresa'),false) then
      select round((product.costo*(1+t.margen_pct/100))/10)*10 into tier_price from public.descuentos_cantidad t where line.cantidad>=t.desde order by desde desc limit 1;
      if tier_price is not null then base_price=least(base_price,tier_price);end if;
     end if;
    end if;
    update public.venta_items set precio=base_price,costo=line.costo where id=line.id;
   end if;
  end loop;
  select coalesce(sum(cantidad*precio),0) into subtotal_value from public.venta_items where venta_numero=sale_number;
  discount_value=round(subtotal_value*coalesce(sale.descuento_pct,0)/100);
  shipping=coalesce((sale.entrega->>'costoEnvio')::numeric,0);
  update public.ventas set subtotal=subtotal_value,descuento=discount_value,total=subtotal_value-discount_value+shipping where numero=sale_number;
 end loop;
end; $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;

create or replace function public.commit_business_changes(changes jsonb,expected_revision bigint,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare model record; item jsonb; old_value jsonb; key_value jsonb; key_column text; columns_sql text; updates_sql text; current_revision bigint; target_revision bigint; receipt business_internal.mutation_receipts; allowed boolean; defaults jsonb; key_entry record;
begin
 perform public.get_business_identity();
 if jsonb_typeof(changes) is distinct from 'object' or octet_length(changes::text)>5000000 or request_id is null then raise exception 'Cambios inválidos.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(17052028);
 select * into receipt from business_internal.mutation_receipts r where r.request_id=commit_business_changes.request_id;
 if found then
  if receipt.user_id<>auth.uid() then raise exception 'Solicitud no autorizada.' using errcode='42501';end if;
  return jsonb_build_object('revision',receipt.revision);
 end if;
 select revision into current_revision from public.business_revision where id for update;
 if expected_revision is distinct from current_revision then raise exception 'revision_conflict' using errcode='40001';end if;
 if exists(select 1 from jsonb_object_keys(changes) name where not exists(select 1 from business_internal.models m where m.table_name=name)) then raise exception 'Entidad desconocida.' using errcode='22023';end if;
 for model in select * from business_internal.models where changes?table_name order by priority loop
  select exists(select 1 from jsonb_array_elements_text(model.definition->'write') action where public.business_can(action)) into allowed;
  if not allowed then raise exception 'Tu rol no permite modificar %.',model.table_name using errcode='42501';end if;
  if model.table_name='roles' and not public.business_can('module:usuarios') then raise exception 'No tenés permiso para administrar roles.' using errcode='42501';end if;
  key_column=model.definition->'columns'->(model.definition->>'key')->>'column';
  if jsonb_typeof(changes->model.table_name->'upsert') is distinct from 'array' or jsonb_typeof(changes->model.table_name->'delete') is distinct from 'array' then raise exception 'Formato de cambios inválido.';end if;
  select string_agg(format('%I',value->>'column'),','),string_agg(format('%1$I=excluded.%1$I',value->>'column'),',') filter(where key<>model.definition->>'key') into columns_sql,updates_sql from jsonb_each(model.definition->'columns');
  columns_sql=columns_sql||',metadata';updates_sql=coalesce(updates_sql||',','')||'metadata=excluded.metadata';
  if not exists(select 1 from jsonb_each(model.definition->'columns') c where c.value->>'column'='orden') then columns_sql=columns_sql||',orden';updates_sql=updates_sql||',orden=excluded.orden';end if;
  defaults=jsonb_build_object('metadata','{}'::jsonb,'orden',0);
  for key_entry in select key,value from jsonb_each(model.definition->'columns') loop
   defaults=defaults||jsonb_build_object(key_entry.value->>'column',case when key_entry.value->>'type'='boolean' then 'false'::jsonb when key_entry.value->>'type' in ('numeric','integer','bigint') then '0'::jsonb when key_entry.value->>'type'='text[]' then '[]'::jsonb else 'null'::jsonb end);
  end loop;
  for item in select value from jsonb_array_elements(changes->model.table_name->'upsert') loop
   if item->>key_column is null or length(item->>key_column)>200 then raise exception 'Falta la clave de %.',model.table_name using errcode='22023';end if;
   item=defaults||item;
   execute format('select to_jsonb(t) from public.%I t where %I::text=$1',model.table_name,key_column) into old_value using item->>key_column;
   if not business_internal.row_in_scope(model.definition,item) or (old_value is not null and not business_internal.row_in_scope(model.definition,old_value)) then raise exception 'No tenés acceso a esta sucursal.' using errcode='42501';end if;
   if model.table_name='roles' and (item->>'id'='dueno' or (old_value is not null and old_value->>'id'=(select rol_id from public.perfiles where id=auth.uid()))) then raise exception 'No se puede modificar el rol propietario ni tus propios permisos.' using errcode='42501';end if;
   if model.table_name='productos' and old_value is not null and not public.business_can('verCostos') then item=jsonb_set(item,'{costo}',old_value->'costo');end if;
   if model.table_name='clientes' and old_value is not null and not public.business_can('ctaCteLimite') then item=jsonb_set(item,'{limite_credito}',old_value->'limite_credito');end if;
   if model.table_name='configuracion_empresa' and old_value is not null and not public.business_can('gestionarConfig') then raise exception 'No tenés permiso para editar la empresa.' using errcode='42501';end if;
   execute format('insert into public.%1$I(%2$s) select %2$s from jsonb_populate_record(null::public.%1$I,$1) on conflict(%3$I) do update set %4$s',model.table_name,columns_sql,key_column,updates_sql) using item;
  end loop;
 end loop;
 for model in select * from business_internal.models where changes?table_name order by priority desc loop
  key_column=model.definition->'columns'->(model.definition->>'key')->>'column';
  for key_value in select value from jsonb_array_elements(changes->model.table_name->'delete') loop
   execute format('select to_jsonb(t) from public.%I t where %I::text=$1',model.table_name,key_column) into old_value using key_value#>>'{}';
   if old_value is null then continue;end if;
   if not business_internal.row_in_scope(model.definition,old_value) then raise exception 'No tenés acceso a esta sucursal.' using errcode='42501';end if;
   if model.table_name='roles' and old_value->>'id'='dueno' then raise exception 'El rol propietario no se elimina.' using errcode='42501';end if;
   if model.table_name in ('movimientos_stock','movimientos_caja','movimientos_manuales','cuenta_corriente_movimientos','movimientos_proveedor') then raise exception 'Los movimientos registrados no se eliminan; registrá su reversión.' using errcode='42501';end if;
   execute format('delete from public.%I where %I::text=$1',model.table_name,key_column) using key_value#>>'{}';
  end loop;
 end loop;
 perform business_internal.normalize_sales(changes);
 -- Deferred keys are checked before acknowledging the transaction.
 set constraints all immediate;
 target_revision=current_revision+1;
 update public.business_revision set revision=target_revision,updated_at=now() where id;
 insert into business_internal.mutation_receipts values(request_id,auth.uid(),target_revision,now());
 return jsonb_build_object('revision',target_revision);
end; $$;

create or replace function public.load_business_data() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare model record; item jsonb; output jsonb='{}'; rows jsonb; query text; profiles jsonb; version bigint; stamp timestamptz;
begin
 perform public.get_business_identity();
 for model in select * from business_internal.models order by priority loop
  rows='[]';
  if business_internal.model_readable(model.definition) and (model.table_name<>'liquidaciones_sueldo' or public.business_can('sueldosGestionar')) then
   for item in execute format('select to_jsonb(t) from public.%I t order by orden,created_at',model.table_name) loop
    if not business_internal.row_in_scope(model.definition,item) then continue; end if;
    if not public.business_can('verCostos') then
     item=business_internal.redact_costs(item);
     if model.table_name='productos' then item=item||jsonb_build_object('precios_cantidad',case when public.business_can('verPrecios') then (select business_internal.product_tiers(p) from public.productos p where p.codigo=item->>'codigo') else '[]'::jsonb end);end if;
     if model.table_name='productos' then
      item=item||jsonb_build_object('costo',0,'precio_pos',case when public.business_can('verPrecios') then (select business_internal.product_price(p,'pos') from public.productos p where p.codigo=item->>'codigo') else 0 end,'precio_pedidos',case when public.business_can('verPrecios') then (select business_internal.product_price(p,'pedidos') from public.productos p where p.codigo=item->>'codigo') else 0 end);
     end if;
    end if;
    if not public.business_can('verPrecios') and not public.business_can('verMontos') then item=business_internal.redact_money(item);end if;
    rows=rows||jsonb_build_array(item);
   end loop;
  end if;
  output=output||jsonb_build_object(model.table_name,rows);
 end loop;
 select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('sucursales',(select coalesce(jsonb_agg(s.sucursal_id),'[]') from public.usuario_sucursales s where s.usuario_id=p.id))),'[]') into profiles from public.perfiles p where p.id=(select auth.uid()) or public.business_can('gestionarUsuarios');
 select revision,updated_at into version,stamp from public.business_revision where id;
 return jsonb_build_object('tables',output,'profiles',profiles,'revision',version,'updated_at',stamp);
end; $$;

