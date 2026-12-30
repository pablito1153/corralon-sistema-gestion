-- En una venta con envío, en Punto de venta se elige qué se retira (sale por mostrador o por galpón)
-- y qué va a domicilio (27/10/2026). Cada línea guarda venta_items.metadata.retira: lo que se retira
-- queda reservado al cobrar; lo que va en el camión se descuenta. Las líneas sin esa marca (ventas
-- cargadas antes) siguen la regla anterior: se retira lo que sale por mostrador.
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
 $a$i.metadata->>'despacho'='mostrador'$a$,
 $b$coalesce((i.metadata->>'retira')::boolean,i.metadata->>'despacho'='mostrador')$b$]);
