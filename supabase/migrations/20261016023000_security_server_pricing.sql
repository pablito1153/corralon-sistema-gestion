create or replace function business_internal.finite_amount(value numeric,allow_negative boolean default false) returns boolean
language sql immutable set search_path='' as $$
 select value is not null and value>'-Infinity'::numeric and value<'Infinity'::numeric and (allow_negative or value>=0)
$$;
create or replace function business_internal.quoted_price(quote_id text,product_code text,combo_id text,at_time timestamptz default clock_timestamp()) returns numeric
language plpgsql stable security definer set search_path='' as $$
declare q public.presupuestos;v numeric;
begin
 if quote_id is null then return null;end if;
 q=jsonb_populate_record(null::public.presupuestos,business_internal.operation_before('presupuestos',quote_id));
 if q.numero is null or not public.business_branch_allowed(q.sucursal) then return null;end if;
 if coalesce((q.metadata->'validezPrecio'->>'venceEn')::timestamptz,((q.fecha+coalesce(nullif(q.metadata->>'hora',''),'00:00')::time) at time zone 'America/Argentina/Buenos_Aires')+interval '24 hours')<at_time then raise exception 'El presupuesto venció.' using errcode='22023';end if;
 select (line->>'precio')::numeric into v from business_internal.before_children('presupuesto_items','presupuesto_id',q.numero) line where
  (case when combo_id is not null then line->'metadata'->>'comboId'=combo_id else line->>'codigo'=product_code and not coalesce((line->'metadata'->>'esCombo')::boolean,false) end) limit 1;
 return v;
end $$;

create or replace function business_internal.quote_line(quote_id text,channel text,product_code text,combo_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare h jsonb;v jsonb;expires timestamptz;
begin
 if quote_id is null then return null;end if;
 h=business_internal.operation_before(case channel when 'pedidos' then 'pedidos_venta' else 'presupuestos' end,quote_id);
 if h is null or not public.business_branch_allowed(h->>'sucursal') then return null;end if;
 expires=coalesce((h->'metadata'->'validezPrecio'->>'venceEn')::timestamptz,(((h->>'fecha')::date+coalesce(nullif(h->'metadata'->>'hora',''),'00:00')::time) at time zone 'America/Argentina/Buenos_Aires')+interval '24 hours');
 if expires<=clock_timestamp() then raise exception 'El presupuesto venció; renovalo antes de confirmar.' using errcode='22023';end if;
 for v in select * from business_internal.before_children(case channel when 'pedidos' then 'pedido_venta_items' else 'presupuesto_items' end,case channel when 'pedidos' then 'pedido_numero' else 'presupuesto_id' end,quote_id) loop
  if (combo_id is null and v->>'codigo'=product_code and not coalesce((v->'metadata'->>'esCombo')::boolean,false)) or (combo_id is not null and v->'metadata'->>'comboId'=combo_id) then return v;end if;
 end loop;
 return null;
end $$;

create or replace function business_internal.canonical_line(line jsonb,channel text,quote_id text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p public.productos;c public.combos;price numeric;cost_value numeric;tier numeric;parts jsonb;qty numeric=(line->>'cantidad')::numeric;combo_id text;frozen jsonb;
begin
 if not business_internal.finite_amount(qty) or qty<=0 then raise exception 'Cantidad inválida.' using errcode='22023';end if;
 if coalesce((line->>'es_combo')::boolean,(line->'metadata'->>'esCombo')::boolean,false) then
  combo_id=coalesce(nullif(line->>'codigo',''),line->'metadata'->>'comboId');
  select * into c from public.combos where id=combo_id;
  if c.id is null then raise exception 'Combo inválido o inactivo.' using errcode='22023';end if;
  price=case when channel='pedidos' then coalesce(c.precio_pedidos,c.precio) else c.precio end;
  select coalesce(sum(x.cantidad*p.costo),0),jsonb_agg(jsonb_build_object('codigo',x.codigo,'cantidad',x.cantidad) order by x.orden) into cost_value,parts
  from public.combo_componentes x join public.productos p on p.codigo=x.codigo where x.combo_id=c.id;
  if parts is null then raise exception 'El combo no tiene componentes.' using errcode='22023';end if;
  line=jsonb_set(line,'{metadata}',coalesce(line->'metadata','{}')||jsonb_build_object('comboId',c.id,'componentes',parts,'esCombo',true));
  if line?'componentes' then line=jsonb_set(line,'{componentes}',parts);end if;
 else
  select * into p from public.productos where codigo=line->>'codigo' and estado='activo';
  if p.codigo is null then raise exception 'El artículo no está activo.' using errcode='22023';end if;
  price=business_internal.product_price(p,channel);cost_value=p.costo;
  if coalesce((select descuentos_activos from public.configuracion_empresa where id='empresa'),false) then
   select round((p.costo*(1+t.margen_pct/100))/10)*10 into tier from public.descuentos_cantidad t where qty>=t.desde order by desde desc limit 1;
   if tier is not null then price=least(price,tier);end if;
  end if;
 end if;
 frozen=business_internal.quote_line(quote_id,channel,line->>'codigo',combo_id);
 if frozen is not null then
  price=(frozen->>'precio')::numeric;cost_value=coalesce((frozen->>'costo')::numeric,(frozen->'metadata'->>'costo')::numeric,cost_value);
  if combo_id is not null then parts=coalesce(frozen->'componentes',frozen->'metadata'->'componentes',parts);line=jsonb_set(line,'{metadata}',line->'metadata'||jsonb_build_object('componentes',parts));if line?'componentes' then line=jsonb_set(line,'{componentes}',parts);end if;end if;
 end if;
 if not business_internal.finite_amount(price) or not business_internal.finite_amount(cost_value) then raise exception 'Precio o costo inválido.' using errcode='22023';end if;
 -- Users without a price projection submit zero; the server supplies the real price.
 if public.business_can('verPrecios') and (line->>'precio')::numeric is distinct from price then raise exception 'El precio no coincide con la lista o presupuesto autorizado.' using errcode='42501';end if;
 line=jsonb_set(line,'{precio}',to_jsonb(price));
 line=jsonb_set(line,'{metadata}',coalesce(line->'metadata','{}')||jsonb_build_object('costo',cost_value));
 if line?'costo' then line=jsonb_set(line,'{costo}',to_jsonb(cost_value));end if;
 return line;
end $$;

create or replace function business_internal.normalize_sales(changes jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare row_value record;value jsonb;old_value jsonb;line jsonb;canonical jsonb;sub numeric;discount_value numeric;shipping numeric;pct numeric;quote_id text;op text=business_internal.current_operation();
begin
 -- Never run current price lists over an existing charged document.
 for row_value in select distinct n from(
  select (v->>'numero')::bigint n from jsonb_array_elements(coalesce(changes->'ventas'->'upsert','[]')) v
  union select (v->>'venta_numero')::bigint from jsonb_array_elements(coalesce(changes->'venta_items'->'upsert','[]')) v
 ) x where n is not null loop
  select to_jsonb(v) into value from public.ventas v where numero=row_value.n;
  old_value=business_internal.operation_before('ventas',row_value.n::text);
  if old_value is not null and (old_value->>'estado' in('pagado','pendiente_pago') or op in('sale.collect','sale.return')) then continue;end if;
  quote_id=value->'metadata'->>'presupuestoNumero';
  if quote_id is null then select numero into quote_id from public.presupuestos where pedido_numero=row_value.n limit 1;end if;
  if quote_id is not null then
   if not exists(select 1 from public.presupuestos q where q.numero=quote_id and q.pedido_numero=row_value.n and q.estado='convertido' and q.cliente_id=value->>'cliente_id' and q.sucursal=value->>'sucursal' and business_internal.operation_before('presupuestos',q.numero)->>'estado'='vigente') then raise exception 'La venta debe convertir un presupuesto vigente de su cliente en la misma operación.' using errcode='42501';end if;
   update public.ventas set vendedor_id=coalesce((business_internal.operation_before('presupuestos',quote_id)->>'created_by')::uuid,(business_internal.operation_before('presupuestos',quote_id)->'metadata'->>'vendedorId')::uuid),vendedor=business_internal.operation_before('presupuestos',quote_id)->'metadata'->>'vendedor' where numero=row_value.n;
  end if;
  for line in select to_jsonb(i) from public.venta_items i where venta_numero=row_value.n loop
   canonical=business_internal.canonical_line(line,'pos',quote_id);
   update public.venta_items set precio=(canonical->>'precio')::numeric,costo=(canonical->>'costo')::numeric,metadata=canonical->'metadata',componentes=canonical->'componentes' where id=line->>'id';
  end loop;
  select round(coalesce(sum(cantidad*precio),0)) into sub from public.venta_items where venta_numero=row_value.n;
  pct=coalesce((value->>'descuento_pct')::numeric,0);
  if quote_id is not null then
   pct=coalesce((business_internal.operation_before('presupuestos',quote_id)->'metadata'->>'descuentoPct')::numeric,0);
   update public.ventas set descuento_pct=pct where numero=row_value.n;
  end if;
  if pct<0 or pct>100 or not business_internal.finite_amount(pct) or (pct<>0 and quote_id is null and not public.business_can('descuentoManual')) then raise exception 'Descuento no autorizado.' using errcode='42501';end if;
  discount_value=round(sub*pct/100);shipping=coalesce((value->'entrega'->>'costoEnvio')::numeric,0);
  if not business_internal.finite_amount(shipping) then raise exception 'Flete inválido.' using errcode='22023';end if;
  update public.ventas set subtotal=sub,descuento=discount_value,total=sub-discount_value+shipping where numero=row_value.n;
 end loop;
 for row_value in select distinct n from(
  select (v->>'numero')::bigint n from jsonb_array_elements(coalesce(changes->'pedidos_venta'->'upsert','[]')) v
  union select (v->>'pedido_numero')::bigint from jsonb_array_elements(coalesce(changes->'pedido_venta_items'->'upsert','[]')) v
 ) x where n is not null loop
  select to_jsonb(v) into value from public.pedidos_venta v where numero=row_value.n;
  old_value=business_internal.operation_before('pedidos_venta',row_value.n::text);
  if old_value is not null and old_value->>'etapa' not in('presupuesto','rechazado') then continue;end if;
  -- Confirming preserves the server-authorized quote; editing/renewing gets server list values.
  if op<>'order.confirm' or old_value is null then
   for line in select to_jsonb(i) from public.pedido_venta_items i where pedido_numero=row_value.n loop
    canonical=business_internal.canonical_line(line,'pedidos',case when old_value is not null and coalesce((old_value->'metadata'->'validezPrecio'->>'venceEn')::timestamptz,'-infinity')>clock_timestamp() then row_value.n::text else null end);
    update public.pedido_venta_items set precio=(canonical->>'precio')::numeric,costo=(canonical->>'costo')::numeric,metadata=canonical->'metadata' where id=line->>'id';
   end loop;
  end if;
  select round(coalesce(sum(cantidad*precio),0)) into sub from public.pedido_venta_items where pedido_numero=row_value.n;
  pct=coalesce((value->>'descuento_pct')::numeric,0);
  if pct<0 or pct>100 or not business_internal.finite_amount(pct) or (pct<>0 and not public.business_can('descuentoManual') and op<>'order.confirm') then raise exception 'Descuento no autorizado.' using errcode='42501';end if;
  discount_value=round(sub*pct/100);
  shipping=case value->'flete'->>'modo' when 'proporcional' then round((sub-discount_value)*coalesce((value->'flete'->>'pct')::numeric,0)/100) when 'fijo' then round(coalesce((value->'flete'->>'monto')::numeric,0)) else 0 end;
  if coalesce((value->'flete'->>'rural')::boolean,false) then shipping=shipping+round(coalesce((value->'flete'->>'km')::numeric,0)*coalesce((select (flete->>'precioKmRural')::numeric from public.configuracion_empresa where id='empresa'),0));end if;
  if not business_internal.finite_amount(shipping) then raise exception 'Flete inválido.' using errcode='22023';end if;
  update public.pedidos_venta set subtotal=sub,descuento=discount_value,flete_monto=shipping,total=sub-discount_value+shipping where numero=row_value.n;
 end loop;
 -- Budgets also establish prices: they cannot be a bypass to zero-price sales.
 if business_internal.current_operation()='sale.quote' then
  for row_value in select distinct n from(
   select v->>'numero' n from jsonb_array_elements(coalesce(changes->'presupuestos'->'upsert','[]')) v
   union select v->>'presupuesto_id' from jsonb_array_elements(coalesce(changes->'presupuesto_items'->'upsert','[]')) v
  ) x where n is not null loop
   old_value=business_internal.operation_before('presupuestos',row_value.n);
   select to_jsonb(q) into value from public.presupuestos q where numero=row_value.n;
   if value->>'estado'<>'vigente' then continue;end if;
   for line in select to_jsonb(i) from public.presupuesto_items i where presupuesto_id=row_value.n loop
    canonical=business_internal.canonical_line(line,'pos',case when old_value is null then null else row_value.n end);
    update public.presupuesto_items set precio=(canonical->>'precio')::numeric,metadata=canonical->'metadata' where id=line->>'id';
   end loop;

   pct=coalesce((value->'metadata'->>'descuentoPct')::numeric,0);
   if not business_internal.finite_amount(pct) or pct>100 or (pct<>0 and not public.business_can('descuentoManual') and pct is distinct from (old_value->'metadata'->>'descuentoPct')::numeric) then raise exception 'Descuento de presupuesto no autorizado.' using errcode='42501';end if;
   select round(coalesce(sum(cantidad*precio),0)) into sub from public.presupuesto_items where presupuesto_id=row_value.n;
   update public.presupuestos set metadata=metadata||jsonb_build_object('descuentoPct',pct,'descuento',round(sub*pct/100)) where numero=row_value.n;

   if old_value is null then
    update public.presupuestos set fecha=(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date,
     metadata=metadata||jsonb_build_object('validezPrecio',jsonb_build_object('emitidoEn',clock_timestamp(),'venceEn',clock_timestamp()+interval '24 hours'))
     where numero=row_value.n;
   end if;
  end loop;
 end if;
end $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
