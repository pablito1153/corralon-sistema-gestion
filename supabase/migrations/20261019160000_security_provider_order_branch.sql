-- «La orden corresponde a otro proveedor o sucursal»: movimientos_proveedor no tiene columna sucursal, por lo que la comparación
-- nunca podía cumplirse. La sucursal que importa es la de la orden de compra, y debe estar dentro del alcance de quien opera.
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

select pg_temp.patch_function('business_internal.validate_provider_operations(text)',array[
 $a$oc.sucursal=p->>'sucursal'$a$,$b$public.business_branch_allowed(oc.sucursal)$b$]);
revoke all on all functions in schema business_internal from public,anon,authenticated;
