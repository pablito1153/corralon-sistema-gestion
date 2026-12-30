-- Independent rows can be edited concurrently. A shared row still requires
-- its exact revision; retries return the original receipt without reapplying.
alter table business_internal.mutation_receipts add column response jsonb;
create function business_internal.complete_expected(changes jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare table_entry record;item jsonb;key_name text;definition jsonb;
begin
 for table_entry in select * from jsonb_each(changes) loop
  if jsonb_typeof(table_entry.value->'expected') is distinct from 'object' then return false;end if;
 end loop;return true;
end; $$;
create function business_internal.check_expected(changes jsonb) returns void language plpgsql security definer set search_path='' as $$
declare model record;key_column text;item jsonb;id text;actual bigint;expected bigint;
begin
 for model in select * from business_internal.models where changes?table_name loop
  if not(changes->model.table_name?'expected') then continue;end if;
  key_column=model.definition->'columns'->(model.definition->>'key')->>'column';
  for id in select value->>key_column from jsonb_array_elements(changes->model.table_name->'upsert') union select value#>>'{}' from jsonb_array_elements(changes->model.table_name->'delete') loop
   if not(changes->model.table_name->'expected'?id) then raise exception 'revision_conflict' using errcode='40001';end if;
   expected=(changes->model.table_name->'expected'->>id)::bigint;
   execute format('select row_revision from public.%I where %I::text=$1',model.table_name,key_column) into actual using id;
   if actual is distinct from expected then raise exception 'revision_conflict' using errcode='40001';end if;
  end loop;
 end loop;
end; $$;
create function business_internal.changed_versions(changes jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare model record;id text;key_column text;actual bigint;result jsonb='{}';rows jsonb;
begin
 for model in select * from business_internal.models where changes?table_name loop
  key_column=model.definition->'columns'->(model.definition->>'key')->>'column';rows='{}';
  for id in select value->>key_column from jsonb_array_elements(changes->model.table_name->'upsert') union select value#>>'{}' from jsonb_array_elements(changes->model.table_name->'delete') loop
   execute format('select row_revision from public.%I where %I::text=$1',model.table_name,key_column) into actual using id;
   rows=rows||jsonb_build_object(id,actual);
  end loop;
  result=result||jsonb_build_object(model.table_name,rows);
 end loop;return result;
end; $$;

create or replace function public.commit_business_changes(changes jsonb,expected_revision bigint,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare model record; item jsonb; old_value jsonb; key_value jsonb; key_column text; columns_sql text; updates_sql text; current_revision bigint; target_revision bigint; receipt business_internal.mutation_receipts; allowed boolean; response_value jsonb; defaults jsonb; key_entry record;
begin
 perform public.get_business_identity();
 if jsonb_typeof(changes) is distinct from 'object' or octet_length(changes::text)>5000000 or request_id is null then raise exception 'Cambios inválidos.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(17052028);
 select * into receipt from business_internal.mutation_receipts r where r.request_id=commit_business_changes.request_id;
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
  if not allowed then raise exception 'Tu rol no permite modificar %.',model.table_name using errcode='42501';end if;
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
 response_value=jsonb_build_object('revision',target_revision,'row_versions',business_internal.changed_versions(changes));
 insert into business_internal.mutation_receipts(request_id,user_id,revision,created_at,response) values(request_id,auth.uid(),target_revision,now(),response_value);
 return response_value;
end; $$;


revoke all on all functions in schema business_internal from public,anon,authenticated;
