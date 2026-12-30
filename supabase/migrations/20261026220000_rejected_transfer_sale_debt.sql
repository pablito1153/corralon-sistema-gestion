-- Una transferencia de venta o de seña de pedido que no impactó pasa a la cuenta corriente
-- del cliente del documento, por el mismo importe (igual que un pago a cuenta).
do $migration$
declare src text; args text; old_cond text; new_cond text;
begin
 old_cond:=$c$     where x.before_value->>'acreditacion'='pendiente' and x.after_value->>'acreditacion'='rechazada' and x.after_value->>'tipo'='cobro_cc' and x.after_value->'metadata'->>'clienteId'=cc.id;$c$;
 new_cond:=$c$     where x.before_value->>'acreditacion'='pendiente' and x.after_value->>'acreditacion'='rechazada' and (
      (x.after_value->>'tipo'='cobro_cc' and x.after_value->'metadata'->>'clienteId'=cc.id)
      or (x.after_value->>'tipo'='venta' and exists(select 1 from public.ventas v where v.numero=(x.after_value->>'pedido_numero')::bigint and v.cliente_id=cc.id))
      or (x.after_value->>'tipo'='cobro_pedido' and exists(select 1 from public.pedidos_venta v where v.numero=(x.after_value->>'pedido_venta_numero')::bigint and v.cliente_id=cc.id)));$c$;
 select p.prosrc into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
 if position(old_cond in src)=0 then raise exception 'validate_payment_links no tiene la forma esperada';end if;
 src=replace(src,old_cond,new_cond);
 select pg_get_function_identity_arguments(p.oid) into args from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
 execute format('create or replace function business_internal.validate_payment_links(%s) returns void language plpgsql security definer set search_path to %L as %L',args,'',src);
end $migration$;
