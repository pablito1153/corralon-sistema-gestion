-- Driver accounts are read-only and linked to exactly one employee.
alter table public.perfiles add column chofer_id text references public.empleados(id);
create unique index perfiles_chofer_unique on public.perfiles(chofer_id) where chofer_id is not null;
insert into public.roles(id,nombre,sistema,descripcion,modulos,acciones)
values('chofer','Chofer',true,'Consulta exclusivamente sus viajes, adelantos y liquidaciones.',array['transporte'],array[]::text[]);

create or replace function public.business_can(requested text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.perfiles p join public.roles r on r.id=p.rol_id
 where p.id=(select auth.uid()) and p.activo and
 case when p.rol_id='chofer' then requested='module:transporte'
 else r.id='dueno' or requested=any(r.acciones) or (requested like 'module:%' and substring(requested from 8)=any(r.modulos)) end);
$$;

create or replace function public.save_business_user_with_driver(
 actor_user_id uuid,target_user_id uuid,user_email text,user_name text,role_id text,
 all_branches boolean,branch_ids text[],is_active boolean,commission_pos numeric default 0,
 commission_orders numeric default 0,driver_employee_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor public.perfiles; emp public.empleados; result jsonb;
begin
 select * into actor from public.perfiles where id=actor_user_id and activo;
 if actor.id is null or actor.rol_id='chofer' or not exists(select 1 from public.roles where id=actor.rol_id and (id='dueno' or 'gestionarUsuarios'=any(acciones))) then
  raise exception 'No tenés permiso para administrar usuarios.' using errcode='42501';
 end if;
 if not actor.todas_sucursales and (all_branches or exists(select 1 from unnest(branch_ids) b where not exists(select 1 from public.usuario_sucursales us where us.usuario_id=actor.id and us.sucursal_id=b))) then
  raise exception 'No podés asignar sucursales fuera de tu alcance.' using errcode='42501';
 end if;
 if role_id='chofer' then
  select * into emp from public.empleados where id=driver_employee_id for share;
  if emp.id is null or not emp.activo or lower(trim(emp.puesto))<>'chofer' then raise exception 'Elegí un empleado activo con puesto Chofer.' using errcode='22023';end if;
  if all_branches or cardinality(branch_ids)<>1 or not emp.sucursal=any(branch_ids) then raise exception 'La cuenta del chofer debe tener la sucursal de su empleado.' using errcode='22023';end if;
  if exists(select 1 from public.perfiles where chofer_id=emp.id and id<>target_user_id) then raise exception 'Este chofer ya tiene una cuenta vinculada.' using errcode='23505';end if;
 end if;
 result=public.save_business_user(actor_user_id,target_user_id,user_email,user_name,role_id,all_branches,branch_ids,is_active,commission_pos,commission_orders);
 update public.perfiles set chofer_id=case when role_id='chofer' then emp.id else null end where id=target_user_id;
 update public.auditoria set despues=(select to_jsonb(p) from public.perfiles p where p.id=target_user_id)
 where id=(select id from public.auditoria where tabla='perfiles' and registro=target_user_id::text order by created_at desc limit 1);
 return result;
end $$;
revoke all on function public.save_business_user_with_driver(uuid,uuid,text,text,text,boolean,text[],boolean,numeric,numeric,text) from public,anon,authenticated;
grant execute on function public.save_business_user_with_driver(uuid,uuid,text,text,text,boolean,text[],boolean,numeric,numeric,text) to service_role;

create or replace function business_internal.driver_hours(a text,b text)
returns numeric language plpgsql immutable set search_path='' as $$
declare start_min numeric;end_min numeric;
begin
 if a!~'^[0-2]?[0-9]:[0-5][0-9]$' or b!~'^[0-2]?[0-9]:[0-5][0-9]$' then return 0;end if;
 start_min=split_part(a,':',1)::numeric*60+split_part(a,':',2)::numeric;
 end_min=split_part(b,':',1)::numeric*60+split_part(b,':',2)::numeric;
 return (case when end_min<start_min then end_min-start_min+1440 else end_min-start_min end)/60;
end $$;
create or replace function business_internal.driver_trip_amount(kind text,t jsonb)
returns numeric language plpgsql stable set search_path='' as $$
declare base numeric; pct numeric; hours numeric;
begin
 if kind='viaje' then return coalesce((t->>'pago_chofer')::numeric,0);end if;
 pct=coalesce((t#>>'{metadata,pctChofer}')::numeric,(select (transporte->>'pctChofer')::numeric from public.configuracion_empresa where id='empresa'),0);
 if kind='flete' then base=round(coalesce((t->>'neto_tn')::numeric,0)*coalesce((t->>'tarifa')::numeric,0));
 else
  select coalesce(sum(business_internal.driver_hours(m->>'ingreso',m->>'salida')),0) into hours from jsonb_array_elements(case when jsonb_array_length(coalesce(t#>'{metadata,marcas}','[]'))>0 then t#>'{metadata,marcas}' else jsonb_build_array(jsonb_build_object('ingreso',t->>'ingreso','salida',t->>'salida')) end) m;
  base=round(coalesce((t->>'tarifa')::numeric,0)*case when t->>'modo'='hora' then hours else 1 end);
 end if;
 return round(base*pct/100);
end $$;

-- Whitelist projection: no sales, general cash, tariffs, company costs, or other drivers.
create or replace function business_internal.driver_business_data()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me public.perfiles; output jsonb; profiles jsonb; ver bigint;stamp timestamptz;
 model record;t jsonb;safe jsonb;rows jsonb;amount numeric;kind text;
begin
 select * into me from public.perfiles where id=(select auth.uid()) and activo and rol_id='chofer';
 if me.id is null then raise exception 'Acceso exclusivo para choferes.' using errcode='42501';end if;
 select coalesce(jsonb_object_agg(table_name,'[]'::jsonb),'{}') into output from business_internal.models;
 output=output||jsonb_build_object(
 'roles',jsonb_build_array(jsonb_build_object('id','chofer','nombre','Chofer','sistema',true,'modulos',jsonb_build_array('transporte'),'acciones','[]'::jsonb)),
 'sucursales',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'nombre',s.nombre,'activa',s.activa)),'[]') from public.sucursales s where s.activa and public.business_branch_allowed(s.id)),
 'empleados',(select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'nombre',e.nombre,'puesto',e.puesto,'sucursal',e.sucursal,'activo',e.activo,'licencia',e.licencia,'cnrt',e.cnrt)),'[]') from public.empleados e where e.id=me.chofer_id and public.business_branch_allowed(e.sucursal)),
 'configuracion_empresa',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'empresa',c.empresa,'telefono',c.telefono,'transporte','{}'::jsonb,'puestos','[]'::jsonb,'metadata',jsonb_build_object('logo',c.metadata->'logo'))),'[]') from public.configuracion_empresa c));
 for model in select * from (values('fletes','flete'),('trabajos_transporte','interno'),('viajes_proveedor','viaje')) as m(tab,kind) loop
  rows='[]';
  for t in execute format('select to_jsonb(t) from public.%I t join public.empleados e on e.id=t.chofer_id where t.chofer_id=$1 and public.business_branch_allowed(e.sucursal) order by t.fecha,t.id',model.tab) using me.chofer_id loop
   amount=business_internal.driver_trip_amount(model.kind,t);
   safe=jsonb_build_object('id',t->'id','fecha',t->'fecha','detalle',t->'detalle','motivo',t->'motivo','empresa',t->'empresa','chofer_id',me.chofer_id,'vehiculo_id',t->'vehiculo_id','pagado_chofer',t->'pagado_chofer',
     'inicio',t->'inicio','llegada',t->'llegada','ingreso',t->'ingreso','salida',t->'salida','origen',t->'origen','destino',t->'destino','km',t->'km','tramos',coalesce(t->'tramos','[]'),
     'pago_chofer',amount,'litros',t->'litros','row_revision',t->'row_revision',
     'egresos',(select coalesce(jsonb_agg(jsonb_build_object('id',e->'id','fecha',e->'fecha','descripcion',e->'descripcion','abona','chofer','cantidad',e->'cantidad','pu',e->'pu','reintegrado',e->'reintegrado')),'[]') from jsonb_array_elements(coalesce(nullif(t->'egresos','null'),'[]')) e where e->>'abona'='chofer'),
     'metadata',jsonb_build_object('pagoChoferCalculado',amount,'marcas',coalesce(t#>'{metadata,marcas}','[]')));
   rows=rows||jsonb_build_array(safe);
  end loop;
  output=output||jsonb_build_object(model.tab,rows);
 end loop;
 output=output||jsonb_build_object(
 'adelantos_chofer',(select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'empleado_id',a.empleado_id,'fecha',a.fecha,'monto',a.monto,'observacion',a.observacion,'descontado',a.descontado,'row_revision',a.row_revision)),'[]') from public.adelantos_chofer a join public.empleados e on e.id=a.empleado_id where a.empleado_id=me.chofer_id and public.business_branch_allowed(e.sucursal)),
 'pagos_chofer',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'empleado_id',p.empleado_id,'fecha',p.fecha,'modalidad',p.modalidad,'bruto',p.bruto,'adelantos',p.adelantos,'neto',p.neto,'row_revision',p.row_revision,
  'detalle',case when p.detalle->>'version'='1' then jsonb_build_object('version',1,'desde',p.detalle->'desde','hasta',p.detalle->'hasta','modo',p.detalle->'modo',
  'items',(select coalesce(jsonb_agg(i-'base'-'pct'),'[]') from jsonb_array_elements(p.detalle->'items') i where i->>'choferId'=me.chofer_id)) else null end,
  'metadata',jsonb_build_object('A',p.metadata->'A','B',p.metadata->'B','C',p.metadata->'C','reint',p.metadata->'reint','ads',p.metadata->'ads','medioPago',p.metadata->'medioPago','referencia',p.metadata->'referencia','observacion',p.metadata->'observacion','empleadoNombre',p.metadata->'empleadoNombre'))),'[]') from public.pagos_chofer p join public.empleados e on e.id=p.empleado_id where p.empleado_id=me.chofer_id and public.business_branch_allowed(e.sucursal)),
 'vehiculos',(select coalesce(jsonb_agg(jsonb_build_object('id',v.id,'nombre',v.nombre,'dominio',v.dominio,'tipo',v.tipo,'activo',v.activo)),'[]') from public.vehiculos v where v.chofer_id=me.chofer_id or exists(select 1 from public.fletes f where f.chofer_id=me.chofer_id and f.vehiculo_id=v.id) or exists(select 1 from public.trabajos_transporte f where f.chofer_id=me.chofer_id and f.vehiculo_id=v.id) or exists(select 1 from public.viajes_proveedor f where f.chofer_id=me.chofer_id and f.vehiculo_id=v.id)));
 select jsonb_build_array(jsonb_build_object('id',me.id,'nombre',me.nombre,'email',me.email,'rol_id','chofer','todas_sucursales',false,'activo',true,'chofer_id',me.chofer_id,'sucursales',(select coalesce(jsonb_agg(sucursal_id),'[]') from public.usuario_sucursales where usuario_id=me.id))) into profiles;
 select revision,updated_at into ver,stamp from public.business_revision where id;
 return jsonb_build_object('tables',output,'profiles',profiles,'sequences','{}'::jsonb,'revision',ver,'updated_at',stamp);
end $$;
revoke all on function business_internal.driver_hours(text,text) from public,anon,authenticated;
revoke all on function business_internal.driver_trip_amount(text,jsonb) from public,anon,authenticated;
revoke all on function business_internal.driver_business_data() from public,anon,authenticated;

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
    rows=rows||jsonb_build_array(item);
   end loop;
  end if;
  output=output||jsonb_build_object(model.table_name,rows);
 end loop;
 select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('sucursales',(select coalesce(jsonb_agg(s.sucursal_id),'[]') from public.usuario_sucursales s where s.usuario_id=p.id))),'[]') into profiles from public.perfiles p where p.id=(select auth.uid()) or public.business_can('gestionarUsuarios');
 select revision,updated_at into version,stamp from public.business_revision where id;
 return jsonb_build_object('tables',output,'profiles',profiles,'sequences',jsonb_build_object('numeroSeq',(select coalesce(max(numero),0)+1 from public.ventas),'pvSeq',(select coalesce(max(numero),0)+1 from public.pedidos_venta),'numeroOCSeq',(select coalesce(max(numero),0)+1 from public.ordenes_compra),'intercambioSeq',(select coalesce(max(numero),0)+1 from public.intercambios_stock),'hojaSeq',(select coalesce(max(numero),0)+1 from public.hojas_reparto),'ordenTransporte',(select coalesce(max(numero),0)+1 from public.fletes)),'revision',version,'updated_at',stamp);
end; $function$
;
