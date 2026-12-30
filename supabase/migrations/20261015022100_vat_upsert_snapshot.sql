-- Preserva la captura histórica también al usar INSERT ON CONFLICT.
create or replace function business_internal.snapshot_product_vat() returns trigger language plpgsql security definer set search_path='' as $$
declare current_metadata jsonb=coalesce(new.metadata,'{}'); prior jsonb='{}'; row_data jsonb; components jsonb; component jsonb; product public.productos; price numeric; weight numeric; total numeric=0; low numeric=0; rate numeric; distribution jsonb; had_prior boolean=false;
begin
 -- INSERT ... ON CONFLICT runs BEFORE INSERT before deciding to update an existing row.
 if tg_op='UPDATE' then prior=old.metadata;
 else
  row_data=to_jsonb(new);
  execute format('select metadata from public.%I where %I::text=$1',tg_table_name,case when tg_table_name='productos' then 'codigo' else 'id' end)
   into prior using row_data->>(case when tg_table_name='productos' then 'codigo' else 'id' end);
 end if;
 had_prior=prior is not null;prior=coalesce(prior,'{}');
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
  if had_prior then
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
revoke all on function business_internal.snapshot_product_vat() from public,anon,authenticated;
