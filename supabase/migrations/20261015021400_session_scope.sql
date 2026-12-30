create or replace function business_internal.complete_expected(changes jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare table_entry record;
begin
 if changes='{}'::jsonb then return false;end if;
 for table_entry in select * from jsonb_each(changes) loop if jsonb_typeof(table_entry.value->'expected') is distinct from 'object' then return false;end if;end loop;
 return true;
end; $$;

create or replace function public.get_business_identity() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare profile public.perfiles; role_row public.roles; branch_count integer;
begin
 select * into profile from public.perfiles where id=(select auth.uid()) and activo;
 if not found then raise exception 'Tu cuenta no está habilitada para ingresar al sistema.' using errcode='42501'; end if;
 select * into role_row from public.roles where id=profile.rol_id;
 select count(*) into branch_count from public.sucursales s where s.activa and public.business_branch_allowed(s.id);
 return jsonb_build_object('userId',profile.id,'email',profile.email,'name',profile.nombre,'role',case profile.rol_id when 'dueno' then 'owner' when 'admin_general' then 'admin' else 'staff' end,'roleId',profile.rol_id,'allBranches',profile.todas_sucursales,'branchIds',(select coalesce(jsonb_agg(s.sucursal_id),'[]') from public.usuario_sucursales s where s.usuario_id=profile.id),'branchCount',branch_count,'businessConfigured',exists(select 1 from public.sucursales),'modules',to_jsonb(role_row.modulos),'actions',to_jsonb(role_row.acciones));
end; $$;

create or replace function business_internal.row_in_scope(model jsonb,row_value jsonb) returns boolean language plpgsql stable security definer set search_path='' as $$
declare branch text; parent_model jsonb; parent_value jsonb; employee text;seller uuid;
begin
 if exists(select 1 from public.perfiles where id=auth.uid() and rol_id='preventista') then
  if model->>'table' in('ventas','pedidos_venta') then if row_value->>'vendedor_id' is distinct from auth.uid()::text then return false;end if;end if;
  if model->>'table'='movimientos_caja' then select vendedor_id into seller from public.ventas where numero=(row_value->>'pedido_numero')::bigint;if seller is distinct from auth.uid() then return false;end if;end if;
 end if;
 if model->>'scope' is not null then
  branch=row_value->>(model->'columns'->(model->>'scope')->>'column');
  if coalesce(branch,'')='' then return true; end if;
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


revoke all on all functions in schema business_internal from public,anon,authenticated;
