CREATE OR REPLACE FUNCTION business_internal.normalize_sales(changes jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare sale_number bigint;sale public.ventas;line public.venta_items;product public.productos;combo public.combos;base_price numeric;tier_price numeric;subtotal_value numeric;discount_value numeric;shipping numeric;order_number bigint;order_row public.pedidos_venta;order_line public.pedido_venta_items;
begin
 for sale_number in select distinct n from (
  select (v->>'numero')::bigint n from jsonb_array_elements(coalesce(changes->'ventas'->'upsert','[]')) v
  union select (v->>'venta_numero')::bigint from jsonb_array_elements(coalesce(changes->'venta_items'->'upsert','[]')) v
 ) affected where n is not null loop
  select * into sale from public.ventas where numero=sale_number;
  if not public.business_can('cajaPos') and sale.estado not in('esperando_cobro','cancelado') then raise exception 'Tu rol no puede cobrar ni facturar una venta.' using errcode='42501';end if;
  if not public.business_can('descuentoManual') and coalesce(sale.descuento_pct,0)<>0 then raise exception 'Tu rol no puede aplicar descuentos manuales.' using errcode='42501';end if;
  if sale.estado in('pagado','pendiente_pago') then continue;end if;
  for line in select * from public.venta_items where venta_numero=sale_number loop
   if not public.business_can('verCostos') then
    if line.es_combo then
     select * into combo from public.combos where id=coalesce(line.codigo,line.metadata->>'comboId');
     if combo.id is null then raise exception 'Combo inválido.';end if;
     base_price=combo.precio;
     select coalesce(sum(c.cantidad*p.costo),0) into line.costo from public.combo_componentes c join public.productos p on p.codigo=c.codigo where c.combo_id=combo.id;
    else
     select * into product from public.productos where codigo=line.codigo and estado='activo';if product.codigo is null then raise exception 'El producto ya no está activo.';end if;
     base_price=business_internal.product_price(product,'pos');line.costo=product.costo;
     if coalesce((select descuentos_activos from public.configuracion_empresa where id='empresa'),false) then
      select round((product.costo*(1+t.margen_pct/100))/10)*10 into tier_price from public.descuentos_cantidad t where line.cantidad>=t.desde order by desde desc limit 1;
      if tier_price is not null then base_price=least(base_price,tier_price);end if;
     end if;
    end if;
    update public.venta_items set precio=base_price,costo=line.costo where id=line.id;
   end if;
  end loop;
  select coalesce(sum(cantidad*precio),0) into subtotal_value from public.venta_items where venta_numero=sale_number;
  discount_value=round(subtotal_value*coalesce(sale.descuento_pct,0)/100);
  shipping=coalesce((sale.entrega->>'costoEnvio')::numeric,0);
  update public.ventas set subtotal=subtotal_value,descuento=discount_value,total=subtotal_value-discount_value+shipping where numero=sale_number;
 end loop;
 for order_number in select distinct n from (
  select (v->>'numero')::bigint n from jsonb_array_elements(coalesce(changes->'pedidos_venta'->'upsert','[]')) v
  union select (v->>'pedido_numero')::bigint from jsonb_array_elements(coalesce(changes->'pedido_venta_items'->'upsert','[]')) v
 ) affected where n is not null loop
  select * into order_row from public.pedidos_venta where numero=order_number;
  if not public.business_can('descuentoManual') and coalesce(order_row.descuento_pct,0)<>0 then raise exception 'Tu rol no puede aplicar descuentos manuales.' using errcode='42501';end if;
  for order_line in select * from public.pedido_venta_items where pedido_numero=order_number and id in(select v->>'id' from jsonb_array_elements(coalesce(changes->'pedido_venta_items'->'upsert','[]')) v) loop
   if not public.business_can('verCostos') then
    select * into product from public.productos where codigo=order_line.codigo and estado='activo';if product.codigo is null then raise exception 'El producto ya no está activo.';end if;
    base_price=business_internal.product_price(product,'pedidos');
    if coalesce((select descuentos_activos from public.configuracion_empresa where id='empresa'),false) then
     select round((product.costo*(1+t.margen_pct/100))/10)*10 into tier_price from public.descuentos_cantidad t where order_line.cantidad>=t.desde order by desde desc limit 1;
     if tier_price is not null then base_price=least(base_price,tier_price);end if;
    end if;
    update public.pedido_venta_items set precio=base_price,costo=product.costo where id=order_line.id;
   end if;
  end loop;
  select round(coalesce(sum(cantidad*precio),0)) into subtotal_value from public.pedido_venta_items where pedido_numero=order_number;
  discount_value=round(subtotal_value*coalesce(order_row.descuento_pct,0)/100);
  shipping=case order_row.flete->>'modo' when 'proporcional' then round((subtotal_value-discount_value)*coalesce((order_row.flete->>'pct')::numeric,0)/100) when 'fijo' then round(coalesce((order_row.flete->>'monto')::numeric,0)) else 0 end;
  if coalesce((order_row.flete->>'rural')::boolean,false) then shipping=shipping+round(coalesce((order_row.flete->>'recargoRural')::numeric,0));end if;
  update public.pedidos_venta set subtotal=subtotal_value,descuento=discount_value,flete_monto=shipping,total=subtotal_value-discount_value+shipping where numero=order_number;
 end loop;

end; $function$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
