
-- Defense in depth for callers that do not use the browser UI.
create or replace function public.business_row_read_allowed(model_table text,row_value jsonb) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare model jsonb;
begin
 select definition into model from business_internal.models where table_name=model_table;
 if model is null or not public.business_can('verCostos') or not business_internal.model_readable(model) or not business_internal.row_in_scope(model,row_value) then return false;end if;
 if model_table in('cajas','cierres_caja','caja_movimientos') and not(public.business_can('verMontos') or public.business_can('cierreFinalCaja')) then return false;end if;
 if model_table='liquidaciones_sueldo' and not public.business_can('sueldosGestionar') then return false;end if;
 return true;
end $$;
revoke all on function public.business_row_read_allowed(text,jsonb) from public,anon;
grant execute on function public.business_row_read_allowed(text,jsonb) to authenticated;
do $$ declare m record;begin
 for m in select table_name from business_internal.models loop
  execute format('drop policy if exists business_read on public.%I',m.table_name);
  execute format('create policy business_read on public.%1$I for select to authenticated using(public.business_row_read_allowed(%2$L,to_jsonb(%1$I)))',m.table_name,m.table_name);
  execute format('revoke insert,update,delete,truncate,references,trigger on public.%I from public,anon,authenticated',m.table_name);
 end loop;
end $$;
-- No current application route uses the obsolete snapshot/catalog writer.
-- Removing browser EXECUTE closes its indirect catalog projection route.
do $$ declare signature text;begin
 for signature in select unnest(array['public.save_business_snapshot(jsonb,bigint)','public.load_business_snapshot()','public.publish_catalog(jsonb,jsonb)','public.project_business_catalog()']) loop
  if to_regprocedure(signature) is not null then
   execute format('revoke all on function %s from public,anon,authenticated',to_regprocedure(signature));
  end if;
 end loop;
end $$;

create or replace function business_internal.cash_projection(model_table text,original jsonb,projected jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if model_table='cierres_caja' then
  if public.business_can('cierreFinalCaja') or public.business_can('verMontos') then return case when public.business_can('verCostos') then original else business_internal.redact_costs(original) end;end if;
  projected=projected-array['esperado','diferencia','recontado','otros_medios'];
  projected=jsonb_set(projected,'{metadata}',coalesce(projected->'metadata','{}')-array['detalleCierre','movimientos','diferenciaControl','otrosMedios','transfPendientes']);
 elsif model_table='caja_movimientos' and not(public.business_can('verMontos') or public.business_can('cierreFinalCaja')) then
  projected=projected||jsonb_build_object('monto',0,'metadata',business_internal.redact_money(coalesce(projected->'metadata','{}')));
 end if;
 return projected;
end $$;
create or replace function public.business_profile_visible(target_id uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare actor public.perfiles;target public.perfiles;
begin
 select * into actor from public.perfiles where id=auth.uid() and activo;
 if actor.id is null then return false;end if;
 if target_id=actor.id then return true;end if;
 if not public.business_can('gestionarUsuarios') then return false;end if;
 select * into target from public.perfiles where id=target_id;
 if target.id is null then return false;end if;
 if actor.todas_sucursales then return true;end if;
 return not target.todas_sucursales and not exists(select 1 from public.usuario_sucursales s where s.usuario_id=target_id and not public.business_branch_allowed(s.sucursal_id));
end $$;
revoke all on function public.business_profile_visible(uuid) from public,anon;
grant execute on function public.business_profile_visible(uuid) to authenticated;

create or replace function business_internal.row_in_scope(model jsonb,row_value jsonb) returns boolean language plpgsql stable security definer set search_path='' as $$
declare branch text; parent_model jsonb; parent_value jsonb; employee text;seller uuid;
begin
 if exists(select 1 from public.perfiles where id=auth.uid() and rol_id='preventista') then
  if model->>'table' in('ventas','pedidos_venta') then if row_value->>'vendedor_id' is distinct from auth.uid()::text then return false;end if;end if;
  if model->>'table'='presupuestos' and coalesce(row_value->>'created_by',row_value->'metadata'->>'vendedorId') is distinct from auth.uid()::text then return false;end if;
  if model->>'table'='movimientos_caja' then select vendedor_id into seller from public.ventas where numero=(row_value->>'pedido_numero')::bigint;if seller is distinct from auth.uid() then return false;end if;end if;
 end if;
 if model->>'scope' is not null then
  branch=row_value->>(model->'columns'->(model->>'scope')->>'column');
  if coalesce(branch,'')='' then return exists(select 1 from public.perfiles where id=auth.uid() and rol_id='dueno' and activo); end if;
  if public.business_branch_allowed(branch) then return true; end if;
  if model->>'secondaryScope' is not null then return public.business_branch_allowed(row_value->>(model->'columns'->(model->>'secondaryScope')->>'column')); end if;
  return false;
 end if;
 if model->>'kind'='child' then
  select definition into parent_model from business_internal.models where table_name=model->>'parent';
  execute format('select to_jsonb(t) from public.%I t where %I::text=$1',model->>'parent',parent_model->'columns'->(parent_model->>'key')->>'column') into parent_value using row_value->>(model->'columns'->'__parent'->>'column');
  -- A child may refer to a parent created later in the same deferred transaction.
  if parent_value is null then return true; end if;
  return business_internal.row_in_scope(parent_model,parent_value);
 end if;
 employee=coalesce(row_value->>'empleado_id',row_value->>'chofer_id');
 if employee is not null then
  select sucursal into branch from public.empleados where id=employee;
  if branch is not null then return public.business_branch_allowed(branch); end if;
 end if;
 return true;
end; $$;
create or replace function business_internal.redact_money(value jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare result jsonb;entry record;
begin
 if jsonb_typeof(value)='array' then select coalesce(jsonb_agg(business_internal.redact_money(v)),'[]') into result from jsonb_array_elements(value) v;return result;end if;
 if jsonb_typeof(value)<>'object' then return value;end if;
 result='{}';for entry in select * from jsonb_each(value) loop
  result=result||jsonb_build_object(entry.key,case
   when entry.key ~* '(costo|precio|monto|total|ganancia|margen|importe|comision|saldo|neto|bruto|tarifa|limite_credito|valor_?dia|esperado|diferencia|recontado|ingresos|egresos|cobrado|apertura|fondo|base|interes|recargo)' and jsonb_typeof(entry.value)='number' then '0'::jsonb
   when entry.key='overrides' and jsonb_typeof(entry.value)='object' then (select coalesce(jsonb_object_agg(key,0),'{}') from jsonb_each(entry.value))
   else business_internal.redact_money(entry.value) end);
 end loop;return result;
end; $$;
CREATE OR REPLACE FUNCTION public.load_business_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare model record; item jsonb; original_item jsonb; output jsonb='{}'; rows jsonb; query text; profiles jsonb; version bigint; stamp timestamptz;
begin
 perform public.get_business_identity();
 if exists(select 1 from public.perfiles where id=(select auth.uid()) and rol_id='chofer') then return business_internal.driver_business_data();end if;
 for model in select * from business_internal.models order by priority loop
  rows='[]';
  if business_internal.model_readable(model.definition) and (model.table_name<>'liquidaciones_sueldo' or public.business_can('sueldosGestionar')) then
   for item in execute format('select to_jsonb(t) from public.%I t order by orden,created_at',model.table_name) loop
    if model.table_name not in('sucursales','stock_sucursal') and not business_internal.row_in_scope(model.definition,item) then continue; end if;
    original_item=item;
    if not public.business_can('verCostos') then
     item=business_internal.redact_costs(item);
     if model.table_name='productos' then item=item||jsonb_build_object('precios_cantidad',case when public.business_can('verPrecios') then (select business_internal.product_tiers(p) from public.productos p where p.codigo=item->>'codigo') else '[]'::jsonb end);end if;
     if model.table_name='productos' then
      item=item||jsonb_build_object('costo',0,'precio_pos',case when public.business_can('verPrecios') then (select business_internal.product_price(p,'pos') from public.productos p where p.codigo=item->>'codigo') else 0 end,'precio_pedidos',case when public.business_can('verPrecios') then (select business_internal.product_price(p,'pedidos') from public.productos p where p.codigo=item->>'codigo') else 0 end);
     end if;
    end if;
    if not public.business_can('verPrecios') and not public.business_can('verMontos') then item=business_internal.redact_money(item);end if;
    if public.business_can('module:pos') then item=business_internal.pos_shipping_projection(model.table_name,original_item,item);end if;
    item=business_internal.cash_projection(model.table_name,original_item,item);
    rows=rows||jsonb_build_array(item);
   end loop;
  end if;
  output=output||jsonb_build_object(model.table_name,rows);
 end loop;
 select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('sucursales',(select coalesce(jsonb_agg(s.sucursal_id),'[]') from public.usuario_sucursales s where s.usuario_id=p.id))),'[]') into profiles from public.perfiles p where public.business_profile_visible(p.id);
 select revision,updated_at into version,stamp from public.business_revision where id;
 return jsonb_build_object('tables',output,'profiles',profiles,'sequences',jsonb_build_object('numeroSeq',(select coalesce(max(numero),0)+1 from public.ventas),'pvSeq',(select coalesce(max(numero),0)+1 from public.pedidos_venta),'numeroOCSeq',(select coalesce(max(numero),0)+1 from public.ordenes_compra),'intercambioSeq',(select coalesce(max(numero),0)+1 from public.intercambios_stock),'hojaSeq',(select coalesce(max(numero),0)+1 from public.hojas_reparto),'ordenTransporte',(select coalesce(max(numero),0)+1 from public.fletes)),'revision',version,'updated_at',stamp);
end; $function$;
create or replace function public.save_business_user(actor_user_id uuid,target_user_id uuid,user_email text,user_name text,role_id text,all_branches boolean,branch_ids text[],is_active boolean,commission_pos numeric default 0,commission_orders numeric default 0) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor public.perfiles;target public.perfiles;
begin
 select * into actor from public.perfiles where id=actor_user_id and activo;
 if actor.id is null or not exists(select 1 from public.roles where id=actor.rol_id and ('gestionarUsuarios'=any(acciones) or id='dueno')) then raise exception 'No tenés permiso para administrar usuarios.' using errcode='42501';end if;
 select * into target from public.perfiles where id=target_user_id for update;
 if not actor.todas_sucursales and (all_branches or (target.id is not null and target.todas_sucursales) or exists(select 1 from public.usuario_sucursales s where s.usuario_id=target_user_id and not exists(select 1 from public.usuario_sucursales a where a.usuario_id=actor.id and a.sucursal_id=s.sucursal_id)) or exists(select 1 from unnest(branch_ids) b where not exists(select 1 from public.usuario_sucursales a where a.usuario_id=actor.id and a.sucursal_id=b))) then raise exception 'No podés administrar cuentas fuera de tus sucursales.' using errcode='42501';end if;
 if actor.rol_id<>'dueno' and target.id is not null and not exists(select 1 from public.roles dest join public.roles src on src.id=actor.rol_id where dest.id=target.rol_id and dest.acciones<@src.acciones and dest.modulos<@src.modulos) then raise exception 'No podés administrar una cuenta con permisos superiores a los tuyos.' using errcode='42501';end if;
 if actor.rol_id<>'dueno' and not exists(select 1 from public.roles dest join public.roles src on src.id=actor.rol_id where dest.id=role_id and dest.acciones<@src.acciones and dest.modulos<@src.modulos) then raise exception 'No podés conceder permisos que no tenés.' using errcode='42501';end if;
 if not business_internal.finite_amount(commission_pos) or commission_pos>100 or not business_internal.finite_amount(commission_orders) or commission_orders>100 then raise exception 'Comisión inválida.' using errcode='22023';end if;
 if actor.rol_id<>'dueno' and (role_id in('dueno','admin_general') or target.rol_id in('dueno','admin_general')) then raise exception 'Solo el propietario administra cuentas con acceso completo.' using errcode='42501';end if;
 if target_user_id=actor_user_id and (not is_active or role_id<>actor.rol_id) then raise exception 'No podés desactivar tu cuenta ni cambiar tu propio rol.';end if;
 if role_id='dueno' and not is_active and (select count(*) from public.perfiles where rol_id='dueno' and activo)<=1 then raise exception 'La empresa debe conservar un propietario activo.';end if;
 if not all_branches and cardinality(branch_ids)=0 then raise exception 'Asignale al menos una sucursal al usuario.';end if;
 if exists(select 1 from unnest(branch_ids) b where not exists(select 1 from public.sucursales where id=b and activa)) then raise exception 'Sucursal inválida.';end if;
 if length(trim(user_name)) not between 1 and 160 or user_email!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Completá nombre y correo válidos.';end if;
 insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo,comision_pos,comision_pedidos) values(target_user_id,trim(user_name),lower(trim(user_email)),role_id,all_branches,is_active,commission_pos,commission_orders)
 on conflict(id) do update set nombre=excluded.nombre,email=excluded.email,rol_id=excluded.rol_id,todas_sucursales=excluded.todas_sucursales,activo=excluded.activo,comision_pos=excluded.comision_pos,comision_pedidos=excluded.comision_pedidos,updated_at=now();
 delete from public.usuario_sucursales where usuario_id=target_user_id;
 insert into public.usuario_sucursales select target_user_id,b from unnest(branch_ids) b where not all_branches;
 insert into public.business_members(user_id,role) values(target_user_id,case role_id when 'dueno' then 'owner' when 'admin_general' then 'admin' else 'staff' end) on conflict(user_id) do update set role=excluded.role;
 insert into public.auditoria(tabla,registro,operacion,usuario_id,antes,despues) values('perfiles',target_user_id::text,case when target.id is null then 'INSERT' else 'UPDATE' end,actor_user_id,to_jsonb(target),(select to_jsonb(p) from public.perfiles p where id=target_user_id));
 update public.business_revision set revision=revision+1,updated_at=now() where id;
 return jsonb_build_object('id',target_user_id);
end; $$;
create or replace function public.initialize_business(company_name text,branch_name text,branch_address text,branch_phone text default '') returns jsonb language plpgsql security definer set search_path='' as $$
declare branch_id text;
begin
 if not exists(select 1 from public.perfiles where id=auth.uid() and activo and rol_id='dueno') then raise exception 'Solo el propietario puede configurar la empresa.' using errcode='42501';end if;
 if length(trim(company_name)) not between 1 and 160 or length(trim(branch_name)) not between 1 and 160 or length(trim(branch_address)) not between 1 and 300 then raise exception 'Completá los datos de la empresa y de la sucursal.' using errcode='22023';end if;
 perform pg_advisory_xact_lock(17052028);
 if exists(select 1 from public.sucursales) then raise exception 'La empresa ya está configurada. Administrá sus sucursales desde el sistema.';end if;
 perform set_config('peuser.operation','data.edit',true);perform set_config('peuser.request_id',gen_random_uuid()::text,true);
 branch_id='suc_'||gen_random_uuid()::text;
 insert into public.sucursales(id,nombre,direccion,localidad,telefono,activa) values(branch_id,trim(branch_name),trim(branch_address),'',trim(branch_phone),true);
 update public.configuracion_empresa set empresa=trim(company_name),direccion_fiscal=trim(branch_address),telefono=trim(branch_phone) where id='empresa';
 update public.business_revision set revision=revision+1,updated_at=now() where id;
 perform set_config('peuser.operation','',true);perform set_config('peuser.request_id','',true);
 return public.get_business_identity();
end; $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;

-- Auxiliary APIs must enforce the same branch scope as the snapshot.
drop policy if exists profile_read on public.perfiles;
create policy profile_read on public.perfiles for select to authenticated using(public.business_profile_visible(id));
drop policy if exists profile_branch_read on public.usuario_sucursales;
create policy profile_branch_read on public.usuario_sucursales for select to authenticated using(public.business_profile_visible(usuario_id));
create or replace function public.business_audit_read_allowed(model_table text,old_value jsonb,new_value jsonb) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
 if not(public.business_can('gestionarUsuarios') and public.business_can('verCostos')) then return false;end if;
 if model_table='perfiles' then return public.business_profile_visible(coalesce((new_value->>'id')::uuid,(old_value->>'id')::uuid));end if;
 return (old_value is null or public.business_row_read_allowed(model_table,old_value)) and (new_value is null or public.business_row_read_allowed(model_table,new_value));
end $$;
revoke all on function public.business_audit_read_allowed(text,jsonb,jsonb) from public,anon;
grant execute on function public.business_audit_read_allowed(text,jsonb,jsonb) to authenticated;
drop policy if exists audit_owner_read on public.auditoria;
create policy audit_owner_read on public.auditoria for select to authenticated using(public.business_audit_read_allowed(tabla,antes,despues));
revoke insert,update,delete,truncate,references,trigger on public.auditoria,public.perfiles,public.usuario_sucursales from public,anon,authenticated;
