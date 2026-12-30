-- Security v2. Additive migration: no backfill, repricing or historical data updates.
alter table public.auditoria add column if not exists solicitud_id uuid;
alter table public.auditoria add column if not exists accion text;
create index if not exists auditoria_solicitud_registro_idx on public.auditoria(solicitud_id,tabla,registro,id);
alter table business_internal.mutation_receipts add column if not exists operation text;
alter table business_internal.mutation_receipts add column if not exists request_hash text;

create or replace function business_internal.current_request() returns uuid
language sql stable set search_path='' as $$
 select nullif(current_setting('peuser.request_id',true),'')::uuid
$$;
create or replace function business_internal.current_operation() returns text
language sql stable set search_path='' as $$
 select coalesce(nullif(current_setting('peuser.operation',true),''),'')
$$;
create or replace function business_internal.record_value(value jsonb) returns jsonb
language sql immutable set search_path='' as $$
 select value-array['row_revision','created_at','updated_at','created_by','updated_by','orden']
$$;
create or replace function business_internal.operation_before(model_table text,record_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; key_col text;
begin
 select antes into result from public.auditoria
 where solicitud_id=business_internal.current_request() and tabla=model_table and registro=record_id order by id limit 1;
 if found then return result;end if;
 select definition->'columns'->(definition->>'key')->>'column' into key_col from business_internal.models where table_name=model_table;
 if key_col is null then raise exception 'Entidad no permitida.' using errcode='42501';end if;
 execute format('select to_jsonb(t) from public.%I t where %I::text=$1',model_table,key_col) into result using record_id;
 return result;
end $$;
create or replace function business_internal.operation_after(model_table text,record_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; key_col text;
begin
 select definition->'columns'->(definition->>'key')->>'column' into key_col from business_internal.models where table_name=model_table;
 if key_col is null then raise exception 'Entidad no permitida.' using errcode='42501';end if;
 execute format('select to_jsonb(t) from public.%I t where %I::text=$1',model_table,key_col) into result using record_id;
 return result;
end $$;
create or replace function business_internal.changed_records(model_table text) returns table(record_id text,before_value jsonb,after_value jsonb)
language sql stable security definer set search_path='' as $$
 select a.registro,a.antes,business_internal.operation_after(model_table,a.registro)
 from (select distinct on(registro) registro,antes from public.auditoria
       where solicitud_id=business_internal.current_request() and tabla=model_table order by registro,id) a
$$;
create or replace function business_internal.before_children(model_table text,parent_column text,parent_id text) returns setof jsonb
language plpgsql stable security definer set search_path='' as $$
declare row_value jsonb; key_col text; old_value jsonb;
begin
 if not exists(select 1 from business_internal.models where table_name=model_table) then raise exception 'Entidad no permitida.';end if;
 select definition->'columns'->(definition->>'key')->>'column' into key_col from business_internal.models where table_name=model_table;
 for row_value in execute format('select to_jsonb(t) from public.%I t where %I::text=$1',model_table,parent_column) using parent_id loop
  old_value=business_internal.operation_before(model_table,row_value->>key_col);
  if old_value is not null and old_value->>parent_column=parent_id then return next old_value;end if;
 end loop;
 for old_value in select r.before_value from business_internal.changed_records(model_table) r
   where r.after_value is null and r.before_value->>parent_column=parent_id loop return next old_value;end loop;
end $$;

create or replace function business_internal.audit_row() returns trigger language plpgsql security definer set search_path='' as $$
declare old_value jsonb;new_value jsonb;key_column text;
begin
 old_value=case when tg_op='INSERT' then null else to_jsonb(old) end;
 new_value=case when tg_op='DELETE' then null else to_jsonb(new) end;
 select definition->'columns'->(definition->>'key')->>'column' into key_column from business_internal.models where table_name=tg_table_name;
 insert into public.auditoria(tabla,registro,operacion,usuario_id,antes,despues,solicitud_id,accion)
 values(tg_table_name,coalesce(new_value->>coalesce(key_column,'id'),old_value->>coalesce(key_column,'id'),''),tg_op,auth.uid(),old_value,new_value,business_internal.current_request(),nullif(business_internal.current_operation(),''));
 return coalesce(new,old);
end $$;

create or replace function business_internal.operation_table_allowed(operation text,model_table text) returns boolean language sql immutable set search_path='' as $policy$
 select operation='product.rename' or (model_table='notificaciones' and operation<>'') or coalesce(('{"data.edit":["sucursales","roles","categorias","unidades","zonas_entrega","listas_precios","descuentos_cantidad","configuracion_empresa","clientes","proveedores","obras","productos","producto_proveedores","combos","combo_componentes","historial_precios","notificaciones","stock_sucursal"],"sale.prepare":["ventas","venta_items","presupuestos"],"sale.quote":["presupuestos","presupuesto_items"],"sale.collect":["ventas","venta_items","venta_pagos","movimientos_caja","cuenta_corriente_movimientos","cheques","cajas","caja_movimientos","stock_sucursal","movimientos_stock","acopios","acopio_materiales","acopio_pagos","entregas","entrega_items","ordenes_compra","orden_compra_items","movimientos_proveedor"],"sale.cancel":["ventas"],"sale.return":["ventas","venta_items","notas_credito","nota_credito_items","stock_sucursal","movimientos_stock","acopios","acopio_materiales","cuenta_corriente_movimientos","caja_movimientos"],"order.prepare":["pedidos_venta","pedido_venta_items"],"order.confirm":["pedidos_venta","pedido_venta_items","pedido_venta_pagos","movimientos_caja","cuenta_corriente_movimientos","caja_movimientos","cheques","stock_sucursal","movimientos_stock","acopios","acopio_materiales","entregas","entrega_items","ordenes_compra","orden_compra_items","movimientos_proveedor"],"order.collect":["pedidos_venta","pedido_venta_pagos","movimientos_caja","cuenta_corriente_movimientos","caja_movimientos","cheques","entregas","acopios","acopio_pagos","ordenes_compra","orden_compra_items","movimientos_proveedor","stock_sucursal","movimientos_stock"],"order.cancel":["pedidos_venta","ordenes_compra","movimientos_manuales","caja_movimientos"],"order.progress":["pedidos_venta","entregas","entrega_items"],"order.acopio":["pedidos_venta","acopios","acopio_materiales","stock_sucursal","movimientos_stock"],"acopio.retire":["acopios","acopio_materiales","stock_sucursal","movimientos_stock","entregas","entrega_items"],"acopio.collect":["acopios","acopio_pagos","movimientos_caja","cuenta_corriente_movimientos","caja_movimientos","cheques"],"stock.adjust":["stock_sucursal","movimientos_stock"],"stock.transfer":["stock_sucursal","movimientos_stock"],"stock.exchange":["intercambios_stock","stock_sucursal","movimientos_stock"],"purchase.edit":["ordenes_compra","orden_compra_items","movimientos_proveedor","pedidos_venta","ventas"],"purchase.receive":["ordenes_compra","orden_compra_items","stock_sucursal","movimientos_stock","movimientos_proveedor","pedidos_venta","ventas"],"provider.record":["movimientos_proveedor","ordenes_compra"],"provider.pay":["movimientos_proveedor","movimientos_manuales","caja_movimientos","cheques"],"account.collect":["cuenta_corriente_movimientos","movimientos_caja","caja_movimientos","cheques"],"account.compensate":["cuenta_corriente_movimientos"],"cash.open":["cajas","caja_movimientos"],"cash.entry":["movimientos_manuales","caja_movimientos"],"cash.close":["cajas","caja_movimientos","cierres_caja"],"cash.approve":["cierres_caja"],"cash.reverse":["movimientos_manuales","caja_movimientos"],"transfer.verify":["movimientos_caja","venta_pagos","pedido_venta_pagos","acopio_pagos","caja_movimientos","entregas"],"attendance.clock":["asistencias"],"attendance.correct":["asistencias"],"employee.manage":["empleados"],"payroll.advance":["adelantos_sueldo","movimientos_manuales","caja_movimientos"],"payroll.pay":["liquidaciones_sueldo","adelantos_sueldo","movimientos_manuales","caja_movimientos"],"transport.edit":["fletes","trabajos_transporte","viajes_proveedor","adelantos_chofer","movimientos_transporte","vehiculos","movimientos_manuales","caja_movimientos"],"transport.settle":["pagos_chofer","fletes","trabajos_transporte","viajes_proveedor","adelantos_chofer","movimientos_manuales","caja_movimientos"],"delivery.edit":["entregas","entrega_items","hojas_reparto","hoja_reparto_entregas","pedidos_venta","vehiculos"]}'::jsonb->operation)?model_table,false)
$policy$;

create or replace function business_internal.authorize_operation(operation text) returns void
language plpgsql stable security definer set search_path='' as $$
declare permissions text[];
begin
 perform public.get_business_identity();
 permissions=case operation
 when 'data.edit' then array[]::text[]
 when 'product.rename' then array['articulosGestionar']
 when 'sale.prepare' then array['module:pos','cajaPos']
 when 'sale.quote' then array['module:pos','pedidoCrear']
 when 'sale.collect' then array['cajaPos']
 when 'sale.cancel' then array['module:pos','cajaPos']
 when 'sale.return' then array['devolucion']
 when 'order.prepare' then array['pedidoCrear','pedidoGestionar']
 when 'order.confirm' then array['pedidoGestionar','pedidoCobrar']
 when 'order.collect' then array['pedidoCobrar','cajaPedidos']
 when 'order.cancel' then array['pedidoGestionar']
 when 'order.progress' then array['pedidoGestionar','compras','entregaEstado','hojaReparto']
 when 'order.acopio' then array['pedidoGestionar','acopioRetiro']
 when 'acopio.collect' then array['cajaPos','ctaCtePago','pedidoCobrar']
 when 'acopio.retire' then array['acopioRetiro']
 when 'stock.adjust' then array['inventarioMov']
 when 'stock.transfer' then array['transferirStock']
 when 'stock.exchange' then array['intercambioSolicitar','intercambioGestionar']
 when 'purchase.edit' then array['compras']
 when 'purchase.receive' then array['compras']
 when 'provider.record' then array['compras','proveedoresPagos']
 when 'provider.pay' then array['proveedoresPagos']
 when 'account.collect' then array['ctaCtePago']
 when 'account.compensate' then array['ctaCteCompensar']
 when 'cash.open' then array['cajaPos','cajaPedidos']
 when 'cash.entry' then array['cajaPos','cajaPedidos']
 when 'cash.close' then array['cajaPos','cajaPedidos']
 when 'cash.approve' then array['cierreFinalCaja']
 when 'cash.reverse' then array['cajaPos','cajaPedidos']
 when 'transfer.verify' then array['verificarTransferencias']
 when 'attendance.clock' then array['asistenciaRegistrar']
 when 'attendance.correct' then array['asistenciaCorregir']
 when 'employee.manage' then array['empleadosGestionar','sueldosGestionar']
 when 'payroll.advance' then array['adelantosGestionar','sueldosGestionar']
 when 'payroll.pay' then array['sueldosGestionar']
 when 'transport.edit' then array['transporteGestionar']
 when 'transport.settle' then array['transportePagar']
 else null end;
 if permissions is null or (cardinality(permissions)>0 and not exists(select 1 from unnest(permissions) p where public.business_can(p))) then
  raise exception 'Tu rol no permite la operación %.',operation using errcode='42501';
 end if;
end $$;

create or replace function business_internal.operation_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare operation text=business_internal.current_operation();v jsonb;o jsonb;ctx jsonb;key_col text;
begin
 -- Trusted setup/migrations without an application identity; never reachable through the RPC.
 if auth.uid() is null and session_user in('postgres','supabase_admin') then return coalesce(new,old);end if;
 if business_internal.current_request() is null then raise exception 'Usá una operación autorizada del sistema.' using errcode='42501';end if;
 if not business_internal.operation_table_allowed(operation,tg_table_name) then raise exception 'La operación % no modifica %.',operation,tg_table_name using errcode='42501';end if;
 v=case when tg_op='DELETE' then null else to_jsonb(new) end;
 o=case when tg_op='INSERT' then null else to_jsonb(old) end;
 -- INSERT ... ON CONFLICT runs BEFORE INSERT before BEFORE UPDATE. Resolve the existing row first.
 if tg_op='INSERT' then
  select definition->'columns'->(definition->>'key')->>'column' into key_col from business_internal.models where table_name=tg_table_name;
  execute format('select to_jsonb(t) from public.%I t where %I::text=$1',tg_table_name,key_col) into o using v->>key_col;
 end if;
 if operation='product.rename' then
  ctx=current_setting('peuser.operation_context',true)::jsonb;
  if o is not null and tg_op='UPDATE' and not business_internal.valid_product_rename(tg_table_name,o,v,ctx->>'from',ctx->>'to') then
   raise exception 'El cambio de código no puede alterar importes ni operaciones.' using errcode='42501';
  end if;
  return coalesce(new,old);
 end if;
 if o is not null then
  select definition->'columns'->(definition->>'key')->>'column' into key_col from business_internal.models where table_name=tg_table_name;
  o=business_internal.operation_before(tg_table_name,o->>key_col);
 end if;
 v=business_internal.guard_critical_record(tg_table_name,tg_op,o,v);
 if tg_op='DELETE' then return old;end if;
 new=jsonb_populate_record(new,v);return new;
end $$;

create or replace function business_internal.apply_business_changes(changes jsonb,expected_revision bigint,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare model record; item jsonb; old_value jsonb; key_value jsonb; key_column text; columns_sql text; updates_sql text; current_revision bigint; target_revision bigint; receipt business_internal.mutation_receipts; allowed boolean; response_value jsonb; defaults jsonb; key_entry record;
begin
 perform public.get_business_identity();
 if jsonb_typeof(changes) is distinct from 'object' or octet_length(changes::text)>5000000 or request_id is null then raise exception 'Cambios inválidos.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(17052028);
 select * into receipt from business_internal.mutation_receipts r where r.request_id=apply_business_changes.request_id;
 if found then
  if receipt.user_id<>auth.uid() then raise exception 'Solicitud no autorizada.' using errcode='42501';end if;
  return coalesce(receipt.response,jsonb_build_object('revision',receipt.revision));
 end if;
 select revision into current_revision from public.business_revision where id for update;
 if expected_revision is distinct from current_revision and not business_internal.complete_expected(changes) then raise exception 'revision_conflict' using errcode='40001';end if;
 perform business_internal.check_expected(changes);
 if exists(select 1 from jsonb_object_keys(changes) name where not exists(select 1 from business_internal.models m where m.table_name=name)) then raise exception 'Entidad desconocida.' using errcode='22023';end if;
 for model in select * from business_internal.models where changes?table_name order by priority loop
  select exists(select 1 from jsonb_array_elements_text(model.definition->'write') action where public.business_can(action)) into allowed;
  if not allowed and business_internal.current_operation()='transport.settle' and model.table_name in('fletes','trabajos_transporte','viajes_proveedor','adelantos_chofer') and public.business_can('transportePagar') then allowed=true;end if;
  if not allowed and not(model.table_name='stock_sucursal' and business_internal.current_operation()='data.edit' and public.business_can('articulosGestionar') and not exists(select 1 from jsonb_array_elements(changes->'stock_sucursal'->'upsert') r where coalesce((r->>'cantidad')::numeric,0)<>0) and jsonb_array_length(changes->'stock_sucursal'->'delete')=0) then raise exception 'Tu rol no permite modificar %.',model.table_name using errcode='42501';end if;
  if model.table_name='roles' and not public.business_can('module:usuarios') then raise exception 'No tenés permiso para administrar roles.' using errcode='42501';end if;
  key_column=model.definition->'columns'->(model.definition->>'key')->>'column';
  if jsonb_typeof(changes->model.table_name->'upsert') is distinct from 'array' or jsonb_typeof(changes->model.table_name->'delete') is distinct from 'array' then raise exception 'Formato de cambios inválido.';end if;
  select string_agg(format('%I',value->>'column'),','),string_agg(format('%1$I=excluded.%1$I',value->>'column'),',') filter(where key<>model.definition->>'key') into columns_sql,updates_sql from jsonb_each(model.definition->'columns');
  columns_sql=columns_sql||',metadata';updates_sql=coalesce(updates_sql||',','')||'metadata=excluded.metadata';
  if not exists(select 1 from jsonb_each(model.definition->'columns') c where c.value->>'column'='orden') then columns_sql=columns_sql||',orden';updates_sql=updates_sql||',orden=excluded.orden';end if;
  defaults=jsonb_build_object('metadata','{}'::jsonb,'orden',0);
  for key_entry in select key,value from jsonb_each(model.definition->'columns') loop
   defaults=defaults||jsonb_build_object(key_entry.value->>'column',case when coalesce((key_entry.value->>'nullable')::boolean,false) then 'null'::jsonb when key_entry.value->>'type'='boolean' then 'false'::jsonb when key_entry.value->>'type' in ('numeric','integer','bigint') then '0'::jsonb when key_entry.value->>'type'='text[]' then '[]'::jsonb else 'null'::jsonb end);
  end loop;
  for item in select value from jsonb_array_elements(changes->model.table_name->'upsert') loop
   if item->>key_column is null or length(item->>key_column)>200 then raise exception 'Falta la clave de %.',model.table_name using errcode='22023';end if;
   item=defaults||item;
   execute format('select to_jsonb(t) from public.%I t where %I::text=$1',model.table_name,key_column) into old_value using item->>key_column;
   if model.table_name in('ventas','pedidos_venta') then if old_value is null then item=item||jsonb_build_object('vendedor_id',auth.uid(),'vendedor',(select nombre from public.perfiles where id=auth.uid()));else item=item||jsonb_build_object('vendedor_id',old_value->'vendedor_id','vendedor',old_value->'vendedor');end if;end if;
   if not business_internal.row_in_scope(model.definition,item) or (old_value is not null and not business_internal.row_in_scope(model.definition,old_value)) then raise exception 'No tenés acceso a esta sucursal.' using errcode='42501';end if;
   if model.table_name='roles' and (item->>'id'='dueno' or (old_value is not null and old_value->>'id'=(select rol_id from public.perfiles where id=auth.uid()))) then raise exception 'No se puede modificar el rol propietario ni tus propios permisos.' using errcode='42501';end if;
   if model.table_name='productos' and old_value is not null and not public.business_can('verCostos') then item=jsonb_set(item,'{costo}',old_value->'costo');end if;
   if model.table_name='clientes' and not public.business_can('ctaCteLimite') then item=jsonb_set(item,'{limite_credito}',coalesce(old_value->'limite_credito','0'::jsonb));end if;
   if model.table_name='intercambios_stock' and not public.business_can('intercambioGestionar') and not public.business_can('transferirStock') and (item->>'estado'<>'solicitado' or old_value is not null) then raise exception 'Tu rol solo puede solicitar un intercambio.' using errcode='42501';end if;
   if model.table_name in('cajas','cierres_caja') and not public.business_can(case when item->>'canal'='pos' then 'cajaPos' else 'cajaPedidos' end) and not(model.table_name='cierres_caja' and business_internal.current_operation()='cash.approve' and public.business_can('cierreFinalCaja')) then raise exception 'No tenés permiso para operar esta caja.' using errcode='42501';end if;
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
 response_value=jsonb_build_object('revision',target_revision,'row_versions',business_internal.changed_versions(changes));
 insert into business_internal.mutation_receipts(request_id,user_id,revision,created_at,response) values(request_id,auth.uid(),target_revision,now(),response_value);
 return response_value;
end; $$;

create or replace function public.commit_business_operation(operation text,changes jsonb,expected_revision bigint,request_id uuid,operation_context jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare response_value jsonb;receipt business_internal.mutation_receipts;fingerprint text;old_operation text;old_request text;old_context text;
begin
 perform business_internal.authorize_operation(operation);
 if request_id is null or jsonb_typeof(changes) is distinct from 'object' or jsonb_typeof(operation_context) is distinct from 'object' or octet_length(changes::text)>5000000 or octet_length(operation_context::text)>20000 then raise exception 'Solicitud inválida.' using errcode='22023';end if;
 fingerprint=encode(sha256(convert_to(operation||changes::text||operation_context::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(17052028);
 select * into receipt from business_internal.mutation_receipts r where r.request_id=commit_business_operation.request_id;
 if found then
  if receipt.user_id is distinct from auth.uid() or receipt.operation is distinct from operation or receipt.request_hash is distinct from fingerprint then raise exception 'El identificador pertenece a otra solicitud.' using errcode='42501';end if;
  return receipt.response||jsonb_build_object('snapshot',public.load_business_data());
 end if;
 old_operation=current_setting('peuser.operation',true);old_request=current_setting('peuser.request_id',true);old_context=current_setting('peuser.operation_context',true);
 perform set_config('peuser.operation',operation,true);perform set_config('peuser.request_id',request_id::text,true);perform set_config('peuser.operation_context',operation_context::text,true);
 response_value=business_internal.apply_business_changes(changes,expected_revision,request_id);
 perform business_internal.validate_business_operation(operation,changes,operation_context);
 response_value=response_value||jsonb_build_object('operation',operation,'security_version',2);
 update business_internal.mutation_receipts r set response=response_value,operation=commit_business_operation.operation,request_hash=fingerprint where r.request_id=commit_business_operation.request_id;
 perform set_config('peuser.operation',coalesce(old_operation,''),true);perform set_config('peuser.request_id',coalesce(old_request,''),true);perform set_config('peuser.operation_context',coalesce(old_context,''),true);
 return response_value||jsonb_build_object('snapshot',public.load_business_data());
end $$;

-- The legacy entry point remains for non-critical configuration/contact edits only.
create or replace function public.commit_business_changes(changes jsonb,expected_revision bigint,request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 return public.commit_business_operation('data.edit',changes,expected_revision,request_id,'{}');
end $$;

create or replace function public.commit_product_code_change(changes jsonb,expected_revision bigint,request_id uuid,old_code text,new_code text) returns jsonb language plpgsql security definer set search_path='' as $$
declare receipt business_internal.mutation_receipts; current_revision bigint; response_value jsonb; col record; fingerprint text;
begin
 perform public.get_business_identity();
 if not public.business_can('articulosGestionar') then raise exception 'Tu rol no gestiona artículos.' using errcode='42501';end if;
 if old_code is null or new_code is null or old_code=new_code or new_code !~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$' or request_id is null then raise exception 'Código interno inválido.' using errcode='22023';end if;
 fingerprint=encode(sha256(convert_to(jsonb_build_array(old_code,new_code,changes)::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(17052028);
 select * into receipt from business_internal.mutation_receipts r where r.request_id=commit_product_code_change.request_id;
 if found then
  if (receipt.request_hash is not null and receipt.request_hash<>fingerprint) or receipt.user_id<>auth.uid() or receipt.response->'product_code_change' is distinct from jsonb_build_object('from',old_code,'to',new_code) then raise exception 'Solicitud no autorizada.' using errcode='42501';end if;
  return receipt.response||jsonb_build_object('snapshot',public.load_business_data());
 end if;
 select revision into current_revision from public.business_revision where id for update;
 -- Renaming touches references in all branches, including rows hidden from this role.
 if expected_revision is distinct from current_revision then raise exception 'revision_conflict' using errcode='40001';end if;
 if not exists(select 1 from public.productos where codigo=old_code) then raise exception 'El artículo ya no existe.' using errcode='22023';end if;
 if exists(select 1 from public.productos where codigo<>old_code and (lower(codigo)=lower(new_code) or lower(metadata->>'codigoBarras')=lower(new_code))) then raise exception 'Ese código ya está usado por otro artículo.' using errcode='23505';end if;
 -- Save the edited fields, costs and price history inside this same transaction.
 perform set_config('peuser.operation','data.edit',true);perform set_config('peuser.request_id',request_id::text,true);
 response_value=business_internal.apply_business_changes(changes,expected_revision,request_id);
 perform business_internal.validate_business_operation('data.edit',changes,'{}');
 perform set_config('peuser.operation','product.rename',true);perform set_config('peuser.operation_context',jsonb_build_object('from',old_code,'to',new_code)::text,true);
 set constraints all deferred;
 -- Keep the existing catalog row (and any future attachments) rather than duplicating it.
 update public.catalog_products set codigo=new_code where codigo=old_code;
 update public.catalog_inquiries set producto_codigo=new_code where producto_codigo=old_code;
 update public.productos set codigo=new_code where codigo=old_code;
 -- All physical references; skip the generated venta_items.producto_codigo column.
 for col in select c.table_name,c.column_name from information_schema.columns c join business_internal.models m on m.table_name=c.table_name where c.table_schema='public' and c.table_name<>'productos' and c.column_name in('codigo','producto_codigo') and c.is_generated='NEVER' loop
  execute format('update public.%I set %I=$2 where %I=$1',col.table_name,col.column_name,col.column_name) using old_code,new_code;
 end loop;
 -- These child keys are derived from their parent code by the client serializer.
 update public.stock_sucursal set id='['||to_jsonb(new_code)::text||','||to_jsonb(sucursal)::text||']' where producto_codigo=new_code;
 update public.producto_proveedores set id='['||to_jsonb(new_code)::text||','||orden::text||']' where producto_codigo=new_code;
 -- Nested combo snapshots, deliveries, TOBA and price history. Never rewrite audit records.
 for col in select c.table_name,c.column_name from information_schema.columns c join business_internal.models m on m.table_name=c.table_name where c.table_schema='public' and c.data_type='jsonb' loop
  if col.column_name='overrides' then
   execute format('update public.%1$I set %2$I=(%2$I-$1)||jsonb_build_object($2,%2$I->$1) where %2$I ? $1',col.table_name,col.column_name) using old_code,new_code;
  else
   execute format('update public.%1$I set %2$I=business_internal.rename_product_json(%2$I,$1,$2) where %2$I is distinct from business_internal.rename_product_json(%2$I,$1,$2)',col.table_name,col.column_name) using old_code,new_code;
  end if;
 end loop;
 set constraints all immediate;
 response_value=response_value||jsonb_build_object('product_code_change',jsonb_build_object('from',old_code,'to',new_code));
 update business_internal.mutation_receipts set response=response_value,operation='product.rename',request_hash=fingerprint where mutation_receipts.request_id=commit_product_code_change.request_id;
 perform set_config('peuser.operation','',true);perform set_config('peuser.request_id','',true);perform set_config('peuser.operation_context','',true);
 return response_value||jsonb_build_object('snapshot',public.load_business_data());
end; $$;

do $$ declare model record;begin
 for model in select table_name from business_internal.models loop
  execute format('create trigger security_operation before insert or update or delete on public.%I for each row execute function business_internal.operation_guard()',model.table_name);
 end loop;
end $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
revoke all on function public.commit_business_operation(text,jsonb,bigint,uuid,jsonb) from public,anon;
grant execute on function public.commit_business_operation(text,jsonb,bigint,uuid,jsonb) to authenticated;
revoke all on function public.commit_business_changes(jsonb,bigint,uuid) from public,anon;
grant execute on function public.commit_business_changes(jsonb,bigint,uuid) to authenticated;
