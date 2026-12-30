-- IVA por producto: solo 10,5% y 21%; las operaciones conservan su captura histórica.
create function business_internal.valid_product_vat(value jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare part jsonb; total numeric=0;
begin
 if value?'ivaPct' and value->'ivaPct'<>'null'::jsonb then
  if jsonb_typeof(value->'ivaPct')<>'number' then return false;end if;
  if (value->>'ivaPct')::numeric not in(10.5,21) then return false;end if;
 end if;
 if value?'ivaDistribucion' then
  if jsonb_typeof(value->'ivaDistribucion')<>'array' or jsonb_array_length(value->'ivaDistribucion')=0 then return false;end if;
  for part in select * from jsonb_array_elements(value->'ivaDistribucion') loop
   if jsonb_typeof(part->'ivaPct') is distinct from 'number' or jsonb_typeof(part->'proporcion') is distinct from 'number' then return false;end if;
   if (part->>'ivaPct')::numeric not in(10.5,21) or (part->>'proporcion')::numeric<0 then return false;end if;
   total=total+(part->>'proporcion')::numeric;
  end loop;
  if abs(total-1)>0.000001 then return false;end if;
 end if;
 return true;
end; $$;
create function business_internal.snapshot_product_vat() returns trigger language plpgsql security definer set search_path='' as $$
declare current_metadata jsonb=coalesce(new.metadata,'{}'); prior jsonb='{}'; row_data jsonb; components jsonb; component jsonb; product public.productos; price numeric; weight numeric; total numeric=0; low numeric=0; rate numeric; distribution jsonb;
begin
 if tg_op='UPDATE' then prior=coalesce(old.metadata,'{}');end if;
 if tg_table_name='productos' then
  if current_metadata->>'ivaPct' is null then current_metadata=current_metadata||jsonb_build_object('ivaPct',coalesce((prior->>'ivaPct')::numeric,21));end if;
 elsif coalesce((current_metadata->>'ivaDistribucionPendiente')::boolean,false) then
  if prior?'ivaDistribucion' then
   current_metadata=(current_metadata-'ivaDistribucionPendiente'-'ivaPct')||jsonb_build_object('ivaDistribucion',prior->'ivaDistribucion');
  else
   row_data=to_jsonb(new);
   components=coalesce(nullif(row_data->'componentes','null'::jsonb),current_metadata->'componentes','[]'::jsonb);
   for component in select * from jsonb_array_elements(components) loop
    select * into product from public.productos where codigo=component->>'codigo';
    if product.codigo is null then raise exception 'No se encontró un componente del combo para calcular su IVA.' using errcode='23514';end if;
    rate=coalesce((product.metadata->>'ivaPct')::numeric,21);
    price=coalesce(business_internal.product_price(product,'pos'),product.costo,0);
    weight=greatest(0,price)*greatest(0,coalesce((component->>'cantidad')::numeric,0));total=total+weight;
    if rate=10.5 then low=low+weight;end if;
   end loop;
   if total<=0 then raise exception 'El combo necesita precios de referencia para distribuir el IVA.' using errcode='23514';end if;
   distribution=jsonb_build_array(jsonb_build_object('ivaPct',10.5,'proporcion',low/total),jsonb_build_object('ivaPct',21,'proporcion',1-low/total));
   current_metadata=(current_metadata-'ivaDistribucionPendiente'-'ivaPct')||jsonb_build_object('ivaDistribucion',distribution);
  end if;
 elsif not(current_metadata?'ivaDistribucion') and current_metadata->>'ivaPct' is null then
  if tg_op='UPDATE' then
   if prior?'ivaDistribucion' then current_metadata=current_metadata||jsonb_build_object('ivaDistribucion',prior->'ivaDistribucion');
   else current_metadata=current_metadata||jsonb_build_object('ivaPct',coalesce((prior->>'ivaPct')::numeric,21));end if;
  else
   select coalesce((p.metadata->>'ivaPct')::numeric,21) into rate from public.productos p where p.codigo=new.codigo;
   current_metadata=current_metadata||jsonb_build_object('ivaPct',coalesce(rate,21));
  end if;
 end if;
 new.metadata=current_metadata;
 return new;
end; $$;
revoke all on function business_internal.valid_product_vat(jsonb) from public,anon,authenticated;
revoke all on function business_internal.snapshot_product_vat() from public,anon,authenticated;
alter table public.productos add constraint productos_iva_valido check(business_internal.valid_product_vat(metadata));
create trigger snapshot_product_vat before insert or update on public.productos for each row execute function business_internal.snapshot_product_vat();
alter table public.venta_items add constraint venta_items_iva_valido check(business_internal.valid_product_vat(metadata));
create trigger snapshot_product_vat before insert or update on public.venta_items for each row execute function business_internal.snapshot_product_vat();
alter table public.pedido_venta_items add constraint pedido_venta_items_iva_valido check(business_internal.valid_product_vat(metadata));
create trigger snapshot_product_vat before insert or update on public.pedido_venta_items for each row execute function business_internal.snapshot_product_vat();
alter table public.presupuesto_items add constraint presupuesto_items_iva_valido check(business_internal.valid_product_vat(metadata));
create trigger snapshot_product_vat before insert or update on public.presupuesto_items for each row execute function business_internal.snapshot_product_vat();
alter table public.nota_credito_items add constraint nota_credito_items_iva_valido check(business_internal.valid_product_vat(metadata));
create trigger snapshot_product_vat before insert or update on public.nota_credito_items for each row execute function business_internal.snapshot_product_vat();
alter table public.orden_compra_items add constraint orden_compra_items_iva_valido check(business_internal.valid_product_vat(metadata));
create trigger snapshot_product_vat before insert or update on public.orden_compra_items for each row execute function business_internal.snapshot_product_vat();
