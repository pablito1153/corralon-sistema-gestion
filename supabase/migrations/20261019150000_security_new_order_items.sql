-- Confirmar un pedido nuevo (se crea ya confirmado, con su seña) fallaba con «No se cambian artículos de un pedido confirmado»:
-- operation_before devuelve null para un pedido creado en esta misma solicitud y el coalesce lo trataba como si ya estuviera confirmado.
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

select pg_temp.patch_function('business_internal.guard_critical_record(text,text,jsonb,jsonb)',array[
 $a$coalesce(business_internal.operation_before('pedidos_venta',numero::text)->>'etapa',etapa) not in('presupuesto','rechazado'))$a$,
 $b$coalesce(business_internal.operation_before('pedidos_venta',numero::text)->>'etapa',etapa) not in('presupuesto','rechazado') and not exists(select 1 from public.auditoria au where au.solicitud_id=business_internal.current_request() and au.tabla='pedidos_venta' and au.registro=numero::text and au.operacion='INSERT'))$b$]);
revoke all on all functions in schema business_internal from public,anon,authenticated;
