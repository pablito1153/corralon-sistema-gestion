alter table public.stock_sucursal alter column producto_codigo set not null,alter column sucursal set not null;
alter table public.ventas alter column cliente_id set not null,alter column sucursal set not null;
alter table public.pedidos_venta alter column cliente_id set not null,alter column sucursal set not null;
alter table public.movimientos_stock alter column codigo set not null,alter column sucursal set not null;
alter table public.acopios alter column cliente_id set not null,alter column sucursal set not null;
alter table public.ordenes_compra alter column proveedor_id set not null,alter column sucursal set not null;
alter table public.cajas alter column sucursal set not null,alter column canal set not null;
alter table public.cierres_caja alter column sucursal set not null,alter column canal set not null;
alter table public.intercambios_stock alter column origen set not null,alter column destino set not null;
alter table public.intercambios_stock add foreign key(origen) references public.sucursales(id) deferrable initially deferred,add foreign key(destino) references public.sucursales(id) deferrable initially deferred,add check(origen<>destino),add check(cantidad>0);
do $$ declare model record;begin
 for model in select definition from business_internal.models where definition->>'kind'='child' loop
  execute format('alter table public.%I alter column %I set not null',model.definition->>'table',model.definition->'columns'->'__parent'->>'column');
 end loop;
end; $$;

drop policy catalog_categories_public on public.catalog_categories;
create policy catalog_categories_public on public.catalog_categories for select to anon,authenticated using(exists(select 1 from public.catalog_products p where p.categoria=catalog_categories.id and p.visible));

create or replace function public.load_business_data() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare model record; item jsonb; output jsonb='{}'; rows jsonb; query text; profiles jsonb; version bigint; stamp timestamptz;
begin
 perform public.get_business_identity();
 for model in select * from business_internal.models order by priority loop
  rows='[]';
  if business_internal.model_readable(model.definition) and (model.table_name<>'liquidaciones_sueldo' or public.business_can('sueldosGestionar')) then
   for item in execute format('select to_jsonb(t) from public.%I t order by orden,created_at',model.table_name) loop
    if model.table_name not in('sucursales','stock_sucursal') and not business_internal.row_in_scope(model.definition,item) then continue; end if;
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
 return jsonb_build_object('tables',output,'profiles',profiles,'sequences',jsonb_build_object('numeroSeq',(select coalesce(max(numero),0)+1 from public.ventas),'pvSeq',(select coalesce(max(numero),0)+1 from public.pedidos_venta),'numeroOCSeq',(select coalesce(max(numero),0)+1 from public.ordenes_compra),'intercambioSeq',(select coalesce(max(numero),0)+1 from public.intercambios_stock),'hojaSeq',(select coalesce(max(numero),0)+1 from public.hojas_reparto),'ordenTransporte',(select coalesce(max(numero),0)+1 from public.fletes)),'revision',version,'updated_at',stamp);
end; $$;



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
   if model.table_name='clientes' and not public.business_can('ctaCteLimite') then item=jsonb_set(item,'{limite_credito}',coalesce(old_value->'limite_credito','0'::jsonb));end if;
   if model.table_name='intercambios_stock' and not public.business_can('intercambioGestionar') and not public.business_can('transferirStock') and (item->>'estado'<>'solicitado' or old_value is not null) then raise exception 'Tu rol solo puede solicitar un intercambio.' using errcode='42501';end if;
   if model.table_name in('cajas','cierres_caja') and not public.business_can(case when item->>'canal'='pos' then 'cajaPos' else 'cajaPedidos' end) then raise exception 'No tenés permiso para operar esta caja.' using errcode='42501';end if;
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

