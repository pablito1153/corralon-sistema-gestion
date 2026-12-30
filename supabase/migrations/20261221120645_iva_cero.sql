-- R11 · IVA 0% activado (decisión del cliente, 21/12/2026). El artículo puede ser 0%, 10,5% o 21%.
-- La parte al 0% no discrimina IVA (va íntegra al neto). Las operaciones anteriores conservan su captura histórica.
create or replace function business_internal.valid_product_vat(value jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare part jsonb; total numeric=0;
begin
 if value?'ivaPct' and value->'ivaPct'<>'null'::jsonb then
  if jsonb_typeof(value->'ivaPct')<>'number' then return false;end if;
  if (value->>'ivaPct')::numeric not in(0,10.5,21) then return false;end if;
 end if;
 if value?'ivaDistribucion' then
  if jsonb_typeof(value->'ivaDistribucion')<>'array' or jsonb_array_length(value->'ivaDistribucion')=0 then return false;end if;
  for part in select * from jsonb_array_elements(value->'ivaDistribucion') loop
   if jsonb_typeof(part->'ivaPct') is distinct from 'number' or jsonb_typeof(part->'proporcion') is distinct from 'number' then return false;end if;
   if (part->>'ivaPct')::numeric not in(0,10.5,21) or (part->>'proporcion')::numeric<0 then return false;end if;
   total=total+(part->>'proporcion')::numeric;
  end loop;
  if abs(total-1)>0.000001 then return false;end if;
 end if;
 return true;
end; $$;
revoke all on function business_internal.valid_product_vat(jsonb) from public,anon,authenticated;

-- Combos: la distribución de IVA suma también la parte de componentes al 0%.
do $migration$
declare src text;
 d_old text:='low numeric=0;';
 d_new text:='low numeric=0;zero_w numeric=0;';
 r_old text:='if rate=10.5 then low=low+weight;end if;';
 r_new text:='if rate=10.5 then low=low+weight;elsif rate=0 then zero_w=zero_w+weight;end if;';
 x_old text:='distribution=jsonb_build_array(jsonb_build_object(''ivaPct'',10.5,''proporcion'',low/total),jsonb_build_object(''ivaPct'',21,''proporcion'',1-low/total));';
 x_new text:='distribution=jsonb_build_array(jsonb_build_object(''ivaPct'',10.5,''proporcion'',low/total),jsonb_build_object(''ivaPct'',21,''proporcion'',1-(low+zero_w)/total));
   if zero_w>0 then distribution=jsonb_build_array(jsonb_build_object(''ivaPct'',0,''proporcion'',zero_w/total))||distribution;end if;';
begin
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='snapshot_product_vat';
 if position('zero_w' in src)=0 then
  src=replace(src,E'\r','');
  if position(d_old in src)=0 or position(r_old in src)=0 or position(x_old in src)=0 then
   raise exception 'snapshot_product_vat no tiene la forma esperada (%)',array[position(d_old in src),position(r_old in src),position(x_old in src)];
  end if;
  execute replace(replace(replace(src,d_old,d_new),r_old,r_new),x_old,x_new);
 end if;
end $migration$;
revoke all on function business_internal.snapshot_product_vat() from public,anon,authenticated;
