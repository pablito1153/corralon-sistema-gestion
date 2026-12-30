-- 23/12/2026 · El costo de los artículos se maneja desde Compras.
--  * Al cargar una compra, el costo FINAL de cada artículo (precio sin IVA + IVA de la boleta + flete por unidad) pisa al anterior.
--    El desglose y el costo anterior quedan en productos.metadata.costoDetalle.
--  * El precio de venta NO se mueve: si era automático (costo + margen) queda fijado en el importe vigente. Un artículo sin costo ni
--    precio toma el automático con su primer costo.
--  * Corregir el IVA de la boleta recalcula el costo; cancelar la compra devuelve el anterior de lo que no llegó.
--  * Lo calcula el servidor a partir de la compra guardada, en la misma operación. El navegador no envía costos ni precios.
--  * Las compras ya cargadas y las que se generan solas al cobrar un encargo no cambian costos.
-- Se publica junto con el sistema. ESTADO: verificada en una base local descartable (supabase/tests/costo-compras.sql). Aplicada a producción el 23/12/2026.

create or replace function pg_temp.patch_function(signature text,replacements text[]) returns void language plpgsql as $$
declare d text=replace(pg_get_functiondef(signature::regprocedure),E'\r','');i int;a text;b text;
begin
 for i in 1..array_length(replacements,1) by 2 loop
  a=replace(replacements[i],E'\r','');b=replace(replacements[i+1],E'\r','');
  if position(a in d)=0 then raise exception 'Patrón no encontrado en %: %',signature,a;end if;
  if (length(d)-length(replace(d,a,'')))<>length(a) then raise exception 'Patrón ambiguo (aparece más de una vez) en %: %',signature,a;end if;
  d=replace(d,a,b);
 end loop;
 execute d;
end $$;

-- Flete por unidad con la misma regla que muestra el sistema: % del precio o importe repartido en partes iguales.
create or replace function business_internal.purchase_unit_freight(oc public.ordenes_compra,unit_cost numeric) returns numeric
language sql stable security definer set search_path='' as $$
 select case when oc.pago->>'fleteModo'='pct' then round(unit_cost*coalesce((oc.pago->>'fletePct')::numeric,0)/100,2)
  else coalesce(round(coalesce((oc.pago->>'flete')::numeric,0)/nullif((select sum(i.cantidad) from public.orden_compra_items i where i.orden_compra_id=oc.id),0),2),0) end
$$;

-- Cambia el costo de un artículo, dejando fijo su precio de venta. Devuelve el cambio para el historial (null si el costo es el mismo).
create or replace function business_internal.set_purchase_cost(product_code text,provider text,new_cost numeric,provider_cost numeric,detail jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare p public.productos;channel text;price numeric;before_prices jsonb='{}'::jsonb;changes jsonb='[]'::jsonb;after_price numeric;
begin
 select * into p from public.productos where codigo=product_code for update;
 if new_cost is distinct from p.costo then
  foreach channel in array array['pos','pedidos'] loop
   price=business_internal.product_price(p,channel);before_prices=before_prices||jsonb_build_object(channel,price);
   if price>0 then
    update public.listas_precios l set overrides=coalesce(l.overrides,'{}'::jsonb)||jsonb_build_object(p.codigo,price)
     where l.id=channel and coalesce((l.overrides->>p.codigo)::numeric,0)=0;
   end if;
  end loop;
 end if;
 update public.productos set costo=new_cost,
  metadata=case when detail is null then metadata-'costoDetalle' else metadata||jsonb_build_object('costoDetalle',detail,'costoIvaPct',detail->'ivaPct') end where codigo=product_code;
 if provider_cost is not null then update public.producto_proveedores set costo=provider_cost where producto_codigo=product_code and proveedor_id=provider and costo is distinct from provider_cost;end if;
 if new_cost is not distinct from p.costo then return null;end if;
 changes=changes||jsonb_build_object('tipo','costo','nombre','Costo del artículo','costoAnterior',p.costo,'costoNuevo',new_cost);
 p.costo=new_cost;
 foreach channel in array array['pos','pedidos'] loop
  after_price=business_internal.product_price(p,channel);
  if after_price is distinct from (before_prices->>channel)::numeric then
   changes=changes||jsonb_build_object('tipo','precio','listaId',channel,'nombre',case channel when 'pos' then 'Mostrador' else 'Ventas por pedidos' end,'precioAnterior',(before_prices->>channel)::numeric,'precioNuevo',after_price);
  end if;
 end loop;
 return jsonb_build_object('codigo',p.codigo,'nombre',p.nombre,'categoria',p.categoria,'cambios',changes);
end $$;

create or replace function business_internal.log_purchase_costs(oc public.ordenes_compra,origin text,details jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare actor text;at_time timestamp=clock_timestamp() at time zone 'America/Argentina/Buenos_Aires';
begin
 if jsonb_array_length(details)=0 then return;end if;
 select nombre into actor from public.perfiles where id=auth.uid();
 insert into public.historial_precios(id,fecha,proveedor_id,usuario,productos,orden,metadata)
  values('hp_'||gen_random_uuid(),at_time::date,oc.proveedor_id,actor,jsonb_array_length(details),(select coalesce(max(orden),0)+1 from public.historial_precios),
   jsonb_build_object('hora',to_char(at_time,'HH24:MI'),'registradoEn',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'usuarioId',auth.uid(),'origen',origin||' OC-'||oc.numero,'detalles',details));
end $$;

create or replace function business_internal.apply_purchase_costs(operation text) returns void
language plpgsql security definer set search_path='' as $$
declare c record;it record;oc public.ordenes_compra;p public.productos;d jsonb;prev jsonb;vat numeric;freight numeric;final numeric;rel numeric;details jsonb;one jsonb;
begin
 if operation not in('purchase.edit','purchase.receive','provider.record') then return;end if;
 perform set_config('peuser.purchase_cost','on',true);
 for c in select * from business_internal.changed_records('ordenes_compra') loop
  select * into oc from public.ordenes_compra where id=c.record_id;if not found then continue;end if;details='[]'::jsonb;
  if c.before_value is null and operation='purchase.edit' and oc.estado<>'cancelada' then
   for it in select * from public.orden_compra_items where orden_compra_id=oc.id and costo_unitario>0 order by orden loop
    select * into p from public.productos where codigo=it.codigo;if not found then continue;end if;
    vat=coalesce((oc.pago->>'ivaPct')::numeric,(it.metadata->>'ivaPct')::numeric,0);freight=business_internal.purchase_unit_freight(oc,it.costo_unitario);
    final=round(it.costo_unitario*(1+vat/100)+freight,2);
    select r.costo into rel from public.producto_proveedores r where r.producto_codigo=p.codigo and r.proveedor_id=oc.proveedor_id limit 1;
    prev=p.metadata->'costoDetalle';
    -- Los importes se llaman costo…: así business_internal.redact_costs los oculta a quien no puede ver costos.
    d=jsonb_build_object('ocId',oc.id,'oc',oc.numero,'proveedorId',oc.proveedor_id,'fecha',to_char(oc.fecha,'DD/MM/YYYY'),'costoNeto',it.costo_unitario,'ivaPct',vat,'costoFlete',freight,'costoFinal',final,
     'costoAnterior',p.costo,'costoProvAnterior',rel,'en',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))||case when jsonb_typeof(prev)='object' then jsonb_build_object('previo',prev-'previo') else '{}'::jsonb end;
    one=business_internal.set_purchase_cost(p.codigo,oc.proveedor_id,final,final,d);if one is not null then details=details||one;end if;
   end loop;
   perform business_internal.log_purchase_costs(oc,'Compra',details);
  elsif oc.estado='cancelada' and c.before_value->>'estado' is distinct from 'cancelada' then
   for it in select * from public.orden_compra_items where orden_compra_id=oc.id and coalesce(cantidad_recibida,0)=0 loop
    select * into p from public.productos where codigo=it.codigo;if not found then continue;end if;d=p.metadata->'costoDetalle';
    if d->>'ocId'=oc.id and p.costo=(d->>'costoFinal')::numeric then
     one=business_internal.set_purchase_cost(p.codigo,oc.proveedor_id,(d->>'costoAnterior')::numeric,(d->>'costoProvAnterior')::numeric,d->'previo');if one is not null then details=details||one;end if;
    elsif d->'previo'->>'ocId'=oc.id then
     -- Una compra posterior ya puso otro costo: solo se corrige a qué valor volvería si también se cancelara.
     update public.productos set metadata=jsonb_set(metadata,'{costoDetalle}',(d-'previo')||jsonb_build_object('costoAnterior',d->'previo'->'costoAnterior')
       ||case when d->>'proveedorId'=oc.proveedor_id then jsonb_build_object('costoProvAnterior',d->'previo'->'costoProvAnterior') else '{}'::jsonb end) where codigo=p.codigo;
    end if;
   end loop;
   perform business_internal.log_purchase_costs(oc,'Compra cancelada',details);
  end if;
 end loop;
 -- El IVA de la boleta se corrige mientras la factura está a confirmar: el costo final lo acompaña.
 for c in select * from business_internal.changed_records('movimientos_proveedor') loop
  if c.before_value is null or c.after_value->>'tipo'<>'factura' or c.after_value->'metadata'->>'ivaPct' is null or c.after_value->'metadata'->>'ivaPct' is not distinct from c.before_value->'metadata'->>'ivaPct' then continue;end if;
  select * into oc from public.ordenes_compra where id=c.after_value->>'oc_id' or factura_id=c.record_id limit 1;if not found or oc.estado='cancelada' then continue;end if;details='[]'::jsonb;vat=(c.after_value->'metadata'->>'ivaPct')::numeric;
  for p in select x.* from public.productos x join public.orden_compra_items i on i.codigo=x.codigo and i.orden_compra_id=oc.id where x.metadata->'costoDetalle'->>'ocId'=oc.id loop
   d=p.metadata->'costoDetalle';if p.costo is distinct from (d->>'costoFinal')::numeric then continue;end if;
   final=round((d->>'costoNeto')::numeric*(1+vat/100)+(d->>'costoFlete')::numeric,2);
   one=business_internal.set_purchase_cost(p.codigo,oc.proveedor_id,final,final,d||jsonb_build_object('ivaPct',vat,'costoFinal',final));if one is not null then details=details||one;end if;
  end loop;
  perform business_internal.log_purchase_costs(oc,'IVA corregido en',details);
 end loop;
 perform set_config('peuser.purchase_cost','off',true);
end $$;

-- Las tablas de precios siguen cerradas para una compra enviada por el navegador: solo pasa lo que escribe apply_purchase_costs.
select pg_temp.patch_function('business_internal.operation_guard()',array[
 $a$ if not business_internal.operation_table_allowed(operation,tg_table_name) then$a$,
 $b$ if current_setting('peuser.purchase_cost',true)='on' and tg_table_name in('productos','producto_proveedores','listas_precios','historial_precios') then return coalesce(new,old);end if;
 if not business_internal.operation_table_allowed(operation,tg_table_name) then$b$]);

select pg_temp.patch_function('business_internal.validate_business_operation(text,jsonb,jsonb)',array[
 $a$ perform business_internal.validate_void_operations(operation,operation_context);$a$,
 $b$ perform business_internal.validate_void_operations(operation,operation_context);
 perform business_internal.apply_purchase_costs(operation);$b$]);
revoke all on all functions in schema business_internal from public,anon,authenticated;
