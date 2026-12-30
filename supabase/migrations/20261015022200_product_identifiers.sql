-- Atomic code changes preserve every product reference and the public catalog.
create function business_internal.validate_product_identifiers() returns trigger language plpgsql security definer set search_path='' as $$
declare barcode text; previous_code text;
begin
 perform pg_advisory_xact_lock(17052028);
 previous_code=case when tg_op='UPDATE' then old.codigo else new.codigo end;
 barcode=coalesce(new.metadata->>'codigoBarras','');
 if new.codigo !~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$' or (barcode<>'' and (jsonb_typeof(new.metadata->'codigoBarras')<>'string' or barcode !~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$')) then
  raise exception 'Código interno o código de barras inválido.' using errcode='22023';
 end if;
 if exists(select 1 from public.productos p where p.codigo<>previous_code and (lower(new.codigo) in(lower(p.codigo),lower(nullif(p.metadata->>'codigoBarras',''))) or (barcode<>'' and lower(barcode) in(lower(p.codigo),lower(nullif(p.metadata->>'codigoBarras','')))))) then
  raise exception 'El código interno o de barras ya está usado por otro artículo.' using errcode='23505';
 end if;
 return new;
end; $$;
create trigger validate_product_identifiers before insert or update on public.productos for each row execute function business_internal.validate_product_identifiers();
create unique index productos_internal_code_unique on public.productos(lower(codigo));
create unique index productos_barcode_unique on public.productos(lower(nullif(metadata->>'codigoBarras','')));

create function business_internal.rename_product_json(value jsonb,old_code text,new_code text,parent_key text default '') returns jsonb language plpgsql immutable set search_path='' as $$
declare result jsonb; entry record; child jsonb;
begin
 if jsonb_typeof(value)='array' then
  select coalesce(jsonb_agg(business_internal.rename_product_json(item,old_code,new_code) order by position),'[]') into result from jsonb_array_elements(value) with ordinality a(item,position);return result;
 elsif jsonb_typeof(value)='object' then
  result='{}';for entry in select * from jsonb_each(value) loop
   child=case when entry.key in('codigo','productoCodigo','producto_codigo') and entry.value=to_jsonb(old_code) then to_jsonb(new_code) else business_internal.rename_product_json(entry.value,old_code,new_code,entry.key) end;
   result=result||jsonb_build_object(case when parent_key='overrides' and entry.key=old_code then new_code else entry.key end,child);
  end loop;return result;
 end if;return value;
end; $$;

create function public.commit_product_code_change(changes jsonb,expected_revision bigint,request_id uuid,old_code text,new_code text) returns jsonb language plpgsql security definer set search_path='' as $$
declare receipt business_internal.mutation_receipts; current_revision bigint; response_value jsonb; col record;
begin
 perform public.get_business_identity();
 if not public.business_can('articulosGestionar') then raise exception 'Tu rol no gestiona artículos.' using errcode='42501';end if;
 if old_code is null or new_code is null or old_code=new_code or new_code !~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$' or request_id is null then raise exception 'Código interno inválido.' using errcode='22023';end if;
 perform pg_advisory_xact_lock(17052028);
 select * into receipt from business_internal.mutation_receipts r where r.request_id=commit_product_code_change.request_id;
 if found then
  if receipt.user_id<>auth.uid() or receipt.response->'product_code_change' is distinct from jsonb_build_object('from',old_code,'to',new_code) then raise exception 'Solicitud no autorizada.' using errcode='42501';end if;
  return receipt.response||jsonb_build_object('snapshot',public.load_business_data());
 end if;
 select revision into current_revision from public.business_revision where id for update;
 -- Renaming touches references in all branches, including rows hidden from this role.
 if expected_revision is distinct from current_revision then raise exception 'revision_conflict' using errcode='40001';end if;
 if not exists(select 1 from public.productos where codigo=old_code) then raise exception 'El artículo ya no existe.' using errcode='22023';end if;
 if exists(select 1 from public.productos where codigo<>old_code and (lower(codigo)=lower(new_code) or lower(metadata->>'codigoBarras')=lower(new_code))) then raise exception 'Ese código ya está usado por otro artículo.' using errcode='23505';end if;
 -- Save the edited fields, costs and price history inside this same transaction.
 response_value=public.commit_business_changes(changes,expected_revision,request_id);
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
 update business_internal.mutation_receipts set response=response_value where mutation_receipts.request_id=commit_product_code_change.request_id;
 return response_value||jsonb_build_object('snapshot',public.load_business_data());
end; $$;
revoke all on function business_internal.validate_product_identifiers() from public,anon,authenticated;
revoke all on function business_internal.rename_product_json(jsonb,text,text,text) from public,anon,authenticated;
revoke all on function public.commit_product_code_change(jsonb,bigint,uuid,text,text) from public,anon,authenticated;
grant execute on function public.commit_product_code_change(jsonb,bigint,uuid,text,text) to authenticated;
