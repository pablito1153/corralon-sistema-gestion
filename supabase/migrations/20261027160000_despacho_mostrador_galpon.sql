-- Despacho por mostrador y por galpón (27/10/2026): cada línea de venta guarda desde dónde se entrega
-- (venta_items.metadata.despacho). En una venta con reparto, lo que sale por mostrador lo retira el
-- cliente en el momento: no se descuenta al cobrar, queda reservado igual que un retiro inmediato.
create or replace function pg_temp.patch_function(signature text,replacements text[]) returns void language plpgsql as $$
declare d text=pg_get_functiondef(signature::regprocedure);i int;
begin
 for i in 1..array_length(replacements,1) by 2 loop
  if position(replacements[i+1] in d)>0 and position(replacements[i] in d)=0 then continue;end if;
  if position(replacements[i] in d)=0 then raise exception 'Patrón no encontrado en %: %',signature,replacements[i];end if;
  d=replace(d,replacements[i],replacements[i+1]);
 end loop;
 execute d;
end $$;

select pg_temp.patch_function('business_internal.validate_stock_operation(text)',array[
 $a$    if not assigned and r.after_value->>'modalidad'='retiro' then$a$,
 $b$    if not assigned and (r.after_value->>'modalidad'='retiro' or exists(select 1 from public.venta_items i where i.venta_numero=r.record_id::bigint and i.metadata->>'despacho'='mostrador'
      and (i.codigo=x.codigo or (i.es_combo and exists(select 1 from jsonb_array_elements(coalesce(i.componentes,'[]')) c where c->>'codigo'=x.codigo))))) then$b$,
 $a$(r.after_value->>'modalidad' is distinct from 'retiro' or k not in(select m.codigo from business_internal.sale_materials(r.record_id::bigint) m))$a$,
 $b$(k not in(select m.codigo from business_internal.sale_materials(r.record_id::bigint) m) or (r.after_value->>'modalidad' is distinct from 'retiro' and not exists(select 1 from public.venta_items i where i.venta_numero=r.record_id::bigint and i.metadata->>'despacho'='mostrador'
      and (i.codigo=k or (i.es_combo and exists(select 1 from jsonb_array_elements(coalesce(i.componentes,'[]')) c where c->>'codigo'=k))))))$b$]);
