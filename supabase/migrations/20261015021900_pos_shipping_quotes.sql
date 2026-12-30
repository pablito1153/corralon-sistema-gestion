-- Expose only freight quotation amounts to POS, preserving the existing product-money redaction.
create function business_internal.pos_shipping_projection(table_name text,original jsonb,redacted jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
declare path text[]; key text;
begin
 if table_name='configuracion_empresa' then
  return jsonb_set(redacted,'{flete,precioKmRural}',coalesce(original#>'{flete,precioKmRural}','0'::jsonb));
 elsif table_name='zonas_entrega' then
  return jsonb_set(redacted,'{flete_fijo}',coalesce(original->'flete_fijo','0'::jsonb));
 elsif table_name='ventas' then path=array['entrega'];
 elsif table_name='presupuestos' then path=array['metadata','entrega'];
 else return redacted;
 end if;
 foreach key in array array['costoEnvio','precioKm'] loop
  if (original#>path)?key then
   redacted=jsonb_set(redacted,path||key,original#>(path||key));
  end if;
 end loop;
 return redacted;
end; $$;
revoke all on function business_internal.pos_shipping_projection(text,jsonb,jsonb) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.load_business_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare model record; item jsonb; original_item jsonb; output jsonb='{}'; rows jsonb; query text; profiles jsonb; version bigint; stamp timestamptz;
begin
 perform public.get_business_identity();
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
end; $function$;
revoke all on function public.load_business_data() from public,anon;
grant execute on function public.load_business_data() to authenticated;
