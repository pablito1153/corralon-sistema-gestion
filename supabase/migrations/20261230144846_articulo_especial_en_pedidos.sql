-- 30/12/2026 · Pedidos por encargo de algo que no está en el inventario.
--  · El renglón se guarda sin código, con lo que pidió el cliente en metadata.especial, y queda «a cotizar» con precio 0.
--  · Quien gestiona artículos carga proveedor, costo, precio y demora (metadata.especial.cotizado); las 24 horas corren desde ahí.
--  · Con la seña (mínimo configurable) y en la misma operación nace el artículo «por encargo» y su orden de compra. Nunca antes.
create or replace function pg_temp.patch_function(signature text,replacements text[]) returns void language plpgsql as $$
declare d text=pg_get_functiondef(signature::regprocedure);i int;
begin
 for i in 1..array_length(replacements,1) by 2 loop
  if position(replacements[i] in d)=0 then raise exception 'Patrón no encontrado en %: %',signature,replacements[i];end if;
  if (length(d)-length(replace(d,replacements[i],'')))<>length(replacements[i]) then raise exception 'Patrón ambiguo en %: %',signature,replacements[i];end if;
  d=replace(d,replacements[i],replacements[i+1]);
 end loop;
 execute d;
end $$;

create or replace function business_internal.special_pending(item jsonb) returns boolean language sql immutable set search_path to '' as $$
 select coalesce(item->>'codigo','')='' and coalesce(item->'metadata','{}')?'especial' and jsonb_typeof(item->'metadata'->'especial'->'cotizado') is distinct from 'object' $$;
-- ¿El pedido estaba esperando precio antes de esta operación?
create or replace function business_internal.order_awaited_quote(order_number text) returns boolean language sql stable security definer set search_path to '' as $$
 select exists(select 1 from business_internal.before_children('pedido_venta_items','pedido_numero',order_number) v where business_internal.special_pending(v)) $$;
create or replace function business_internal.plain_name(value text) returns text language sql immutable set search_path to '' as $$
 select btrim(regexp_replace(translate(lower(coalesce(value,'')),'áéíóúüñ','aeiouun'),'[^a-z0-9]+',' ','g')) $$;

-- 1) Precio de un renglón que todavía no es un artículo: solo lo pone quien gestiona artículos; el vendedor conserva lo cotizado mientras esté vigente.
create or replace function business_internal.special_line(line jsonb) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare e jsonb=line->'metadata'->'especial';q jsonb=line->'metadata'->'especial'->'cotizado';old_line jsonb;old_order jsonb;same boolean=false;price numeric=0;cost_value numeric=0;
begin
 if not business_internal.finite_amount((line->>'cantidad')::numeric) or (line->>'cantidad')::numeric<=0 then raise exception 'Cantidad inválida.' using errcode='22023';end if;
 if jsonb_typeof(e) is distinct from 'object' or length(btrim(coalesce(e->>'id','')))=0 or length(btrim(coalesce(e->>'descripcion','')))<3 or length(btrim(coalesce(line->>'nombre','')))<3 or length(line->>'nombre')>300 then
  raise exception 'Describí el artículo que no está en el inventario.' using errcode='22023';end if;
 if not exists(select 1 from public.unidades u where u.nombre=e->>'unidad') then raise exception 'Elegí la unidad del artículo que no está en el inventario.' using errcode='22023';end if;
 select v into old_line from business_internal.before_children('pedido_venta_items','pedido_numero',line->>'pedido_numero') v where v->'metadata'->'especial'->>'id'=e->>'id' limit 1;
 same=old_line is not null and jsonb_typeof(old_line->'metadata'->'especial'->'cotizado')='object' and old_line->>'nombre'=line->>'nombre' and old_line->'metadata'->'especial'->>'unidad'=e->>'unidad';
 if jsonb_typeof(q)='object' and public.business_can('articulosGestionar') and public.business_can('pedidoGestionar') then
  price=(line->>'precio')::numeric;
  cost_value=coalesce(nullif((line->>'costo')::numeric,0),case when same then (old_line->>'costo')::numeric end,0);
  if not business_internal.finite_amount(price) or not business_internal.finite_amount(cost_value) or price<=0 or cost_value<=0 then raise exception 'Cotizar exige costo y precio de venta.' using errcode='22023';end if;
  if not exists(select 1 from public.proveedores p where p.id=q->>'proveedorId') then raise exception 'Elegí el proveedor del artículo cotizado.' using errcode='22023';end if;
  if not exists(select 1 from public.categorias c where c.nombre=q->>'categoria') then raise exception 'Elegí la categoría del artículo cotizado.' using errcode='22023';end if;
 elsif same then
  old_order=business_internal.operation_before('pedidos_venta',line->>'pedido_numero');
  if business_internal.order_awaited_quote(line->>'pedido_numero') or coalesce((old_order->'metadata'->'validezPrecio'->>'venceEn')::timestamptz,'-infinity')>clock_timestamp() then
   price=(old_line->>'precio')::numeric;cost_value=(old_line->>'costo')::numeric;e=old_line->'metadata'->'especial';
  else e=e-'cotizado';end if;
 else e=e-'cotizado';end if;
 return line||jsonb_build_object('precio',price,'costo',cost_value,'metadata',(line->'metadata')||jsonb_build_object('especial',e,'costo',cost_value));
end $$;
select pg_temp.patch_function('business_internal.canonical_line(jsonb,text,text)',array[
$a$begin
 if not business_internal.finite_amount(qty)$a$,$b$begin
 if channel='pedidos' and coalesce(line->>'codigo','')='' and coalesce(line->'metadata','{}')?'especial' then return business_internal.special_line(line);end if;
 if not business_internal.finite_amount(qty)$b$]);

-- 2) Alta del artículo con la seña: los datos salen de lo cotizado, no de la pantalla de quien cobra.
create or replace function business_internal.special_product(model_table text,verb text,old_row jsonb,new_row jsonb) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare item public.pedido_venta_items;q jsonb;especial_id text;
begin
 if old_row is not null or verb='DELETE' then raise exception 'Cobrar un pedido no modifica artículos del inventario.' using errcode='42501';end if;
 especial_id=case when model_table='productos' then new_row->'metadata'->>'pedidoEspecial' else (select p.metadata->>'pedidoEspecial' from public.productos p where p.codigo=new_row->>'producto_codigo') end;
 select i.* into item from public.pedido_venta_items i where i.metadata->'especial'->>'id'=especial_id limit 1;
 q=item.metadata->'especial'->'cotizado';
 if item.id is null or jsonb_typeof(q) is distinct from 'object' then raise exception 'Con la seña solo se da de alta un artículo ya cotizado.' using errcode='42501';end if;
 if model_table='producto_proveedores' then
  if (select count(*) from public.producto_proveedores r where r.producto_codigo=new_row->>'producto_codigo' and r.id<>new_row->>'id')>0 then raise exception 'El artículo nuevo nace con el proveedor cotizado.' using errcode='42501';end if;
  return new_row||jsonb_build_object('proveedor_id',q->>'proveedorId','costo',item.costo,'principal',true);
 end if;
 return new_row||jsonb_build_object('nombre',item.nombre,'categoria',q->>'categoria','unidad',item.metadata->'especial'->>'unidad','costo',item.costo,'estado','activo','por_encargo',true,'publicado',false,
  'margen_pct',least(1000,greatest(0,round((item.precio/item.costo-1)*100,4))));
end $$;
create or replace function business_internal.special_assign(old_row jsonb,new_row jsonb) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare p public.productos;
begin
 select * into p from public.productos where codigo=new_row->>'codigo' and estado='activo' and por_encargo;
 if business_internal.special_pending(old_row) or p.codigo is null or not(p.metadata->>'pedidoEspecial'=old_row->'metadata'->'especial'->>'id' or business_internal.plain_name(p.nombre)=business_internal.plain_name(old_row->>'nombre')) then
  raise exception 'El renglón solo puede pasar a ser el artículo que se cotizó.' using errcode='42501';end if;
 return new_row||jsonb_build_object('nombre',old_row->'nombre','cantidad',old_row->'cantidad','precio',old_row->'precio','costo',old_row->'costo','orden',old_row->'orden','pedido_numero',old_row->'pedido_numero','metadata',old_row->'metadata');
end $$;
select pg_temp.patch_function('business_internal.guard_critical_record(text,text,jsonb,jsonb)',array[
$a$ if model_table='pedido_venta_items' and op='order.confirm' and old_row is not null and v is distinct from o then$a$,
$b$ if op in('order.confirm','order.collect') then
  if model_table in('productos','producto_proveedores') then return business_internal.special_product(model_table,verb,old_row,new_row);end if;
  if model_table='pedido_venta_items' and verb<>'DELETE' and old_row is not null and coalesce(old_row->>'codigo','')='' and coalesce(old_row->'metadata','{}')?'especial' and coalesce(new_row->>'codigo','')<>'' then return business_internal.special_assign(old_row,new_row);end if;
 end if;
 if model_table='pedido_venta_items' and op='order.confirm' and old_row is not null and v is distinct from o then$b$,
$a$  if old_row is null or (coalesce((old_row->'metadata'->'validezPrecio'->>'venceEn')::timestamptz,(((old_row->>'fecha')::date+coalesce(nullif(old_row->'metadata'->>'hora',''),'00:00')::time) at time zone 'America/Argentina/Buenos_Aires')+interval '24 hours')<=clock_timestamp() and$a$,
$b$  if old_row is null or business_internal.order_awaited_quote(old_row->>'numero') or (coalesce((old_row->'metadata'->'validezPrecio'->>'venceEn')::timestamptz,(((old_row->>'fecha')::date+coalesce(nullif(old_row->'metadata'->>'hora',''),'00:00')::time) at time zone 'America/Argentina/Buenos_Aires')+interval '24 hours')<=clock_timestamp() and$b$]);
select pg_temp.patch_function('business_internal.operation_table_allowed(text,text)',array[
 $a$"order.confirm":["pedidos_venta",$a$,$b$"order.confirm":["productos","producto_proveedores","pedidos_venta",$b$,
 $a$"order.collect":["pedidos_venta",$a$,$b$"order.collect":["productos","producto_proveedores","pedido_venta_items","pedidos_venta",$b$]);
-- Quien cobra la seña puede no gestionar artículos: el alta la controla special_product.
select pg_temp.patch_function('business_internal.apply_business_changes(jsonb,bigint,uuid)',array[
 $a$  if not allowed and business_internal.current_operation() in('payroll.advance.void'$a$,
 $b$  if not allowed and model.table_name in('productos','producto_proveedores') and business_internal.current_operation() in('order.confirm','order.collect') then allowed=true;end if;
  if not allowed and business_internal.current_operation() in('payroll.advance.void'$b$]);

-- 3) Reglas del pedido completo: sin precio no se confirma, sin seña mínima no se compra y sin artículo no se entrega.
create or replace function business_internal.special_minimum(order_number bigint) returns numeric language sql stable security definer set search_path to '' as $$
 select round(coalesce(sum(i.cantidad*i.precio),0)*(1-coalesce(max(v.descuento_pct),0)/100)*least(100,greatest(0,coalesce((select nullif(c.metadata->>'senaMinimaEspecialPct','')::numeric from public.configuracion_empresa c where c.id='empresa'),50)))/100)
 from public.pedido_venta_items i join public.pedidos_venta v on v.numero=i.pedido_numero where i.pedido_numero=order_number and i.metadata?'especial' $$;
create or replace function business_internal.validate_special_orders(operation text) returns void language plpgsql security definer set search_path to '' as $$
declare r record;o public.pedidos_venta;paid numeric;
begin
 for r in select distinct n from(
   select coalesce(after_value->>'numero',before_value->>'numero')::bigint n from business_internal.changed_records('pedidos_venta')
   union select (after_value->>'pedido_numero')::bigint from business_internal.changed_records('pedido_venta_items')
   union select (after_value->>'pedido_numero')::bigint from business_internal.changed_records('pedido_venta_pagos')) x
  where n is not null and exists(select 1 from public.pedido_venta_items i where i.pedido_numero=x.n and i.metadata?'especial') loop
  select * into o from public.pedidos_venta where numero=r.n;
  if o.etapa not in('solicitado','recibido','entregado') then continue;end if;
  if exists(select 1 from public.pedido_venta_items i where i.pedido_numero=r.n and business_internal.special_pending(to_jsonb(i))) then raise exception 'Falta cotizar un artículo que no está en el inventario: cargá proveedor, costo y precio antes de confirmar.' using errcode='22023';end if;
  select coalesce(sum(monto),0) into paid from public.pedido_venta_pagos where pedido_numero=r.n;
  if exists(select 1 from public.pedido_venta_items i where i.pedido_numero=r.n and i.codigo is null and i.metadata?'especial') then
   if o.etapa<>'solicitado' then raise exception 'Falta cobrar la seña: el artículo que no está en el inventario todavía no se compró.' using errcode='22023';end if;
   if paid>0 then raise exception 'Con la seña se da de alta el artículo que no estaba en el inventario. Actualizá la página y volvé a cobrar.' using errcode='22023';end if;
  end if;
  if operation in('order.confirm','order.collect') and paid+1<business_internal.special_minimum(r.n) and exists(select 1 from business_internal.changed_records('pedido_venta_items') c
    where c.after_value->>'pedido_numero'=r.n::text and coalesce(c.before_value->>'codigo','')='' and coalesce(c.after_value->>'codigo','')<>'' and coalesce(c.after_value->'metadata','{}')?'especial') then
   raise exception 'Los artículos que se traen especialmente piden una seña de al menos $ %.',business_internal.special_minimum(r.n) using errcode='22023';end if;
 end loop;
 if operation in('order.confirm','order.collect') and exists(select 1 from business_internal.changed_records('productos') c where c.before_value is null and not exists(select 1 from public.pedido_venta_items i where i.codigo=c.record_id and i.metadata->'especial'->>'id'=c.after_value->'metadata'->>'pedidoEspecial')) then
  raise exception 'Con la seña solo se da de alta el artículo del pedido.' using errcode='42501';end if;
end $$;

-- 4) Quien cobra sin ver costos generaba la orden de compra (y la deuda con el proveedor) en $ 0: el servidor completa el costo del proveedor.
create or replace function business_internal.fill_order_purchase_costs(operation text) returns void language plpgsql security definer set search_path to '' as $$
declare r record;neto_oc numeric;
begin
 if operation not in('order.confirm','order.collect','sale.collect') or public.business_can('verCostos') then return;end if;
 perform set_config('peuser.encargo_cost','on',true);
 for r in select c.record_id id,c.after_value->>'proveedor_id' proveedor,c.after_value->>'factura_id' factura from business_internal.changed_records('ordenes_compra') c where c.before_value is null and c.after_value->>'pedido_numero' is not null loop
  update public.orden_compra_items i set costo_unitario=coalesce((select nullif(pp.costo,0) from public.producto_proveedores pp where pp.producto_codigo=i.codigo and pp.proveedor_id=r.proveedor limit 1),(select p.costo from public.productos p where p.codigo=i.codigo),0)
   where i.orden_compra_id=r.id and coalesce(i.costo_unitario,0)=0;
  select round(coalesce(sum(cantidad*costo_unitario),0),2) into neto_oc from public.orden_compra_items where orden_compra_id=r.id;
  update public.movimientos_proveedor m set neto=neto_oc,total=neto_oc+coalesce(m.iva,0) where m.id=r.factura and m.oc_id=r.id and m.tipo='factura' and m.provisoria and coalesce(m.total,0)=0;
 end loop;
 perform set_config('peuser.encargo_cost','',true);
end $$;
select pg_temp.patch_function('business_internal.operation_guard()',array[
 $a$ if current_setting('peuser.sale_correct',true)='on'$a$,
 $b$ if current_setting('peuser.encargo_cost',true)='on' and tg_op='UPDATE' and tg_table_name in('orden_compra_items','movimientos_proveedor') then return new;end if;
 if current_setting('peuser.sale_correct',true)='on'$b$]);
select pg_temp.patch_function('business_internal.validate_business_operation(text,jsonb,jsonb)',array[
 $a$ perform business_internal.validate_sale_operations(operation);$a$,
 $b$ perform business_internal.fill_order_purchase_costs(operation);
 perform business_internal.validate_special_orders(operation);
 perform business_internal.validate_sale_operations(operation);$b$]);

revoke all on function business_internal.special_pending(jsonb),business_internal.order_awaited_quote(text),business_internal.plain_name(text),business_internal.special_line(jsonb),business_internal.special_product(text,text,jsonb,jsonb),
 business_internal.special_assign(jsonb,jsonb),business_internal.special_minimum(bigint),business_internal.validate_special_orders(text),business_internal.fill_order_purchase_costs(text) from public,anon,authenticated;
