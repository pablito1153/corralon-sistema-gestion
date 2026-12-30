-- 30/12/2026 · Volver a pedirle al proveedor lo de una venta de mostrador ya cobrada: la venta pasa a seguir la orden de compra nueva.
-- Solo dentro de una compra y solo ese dato; estado, importes, artículos y cliente siguen siendo históricos.
do $m$
declare d text=pg_get_functiondef('business_internal.guard_critical_record(text,text,jsonb,jsonb)'::regprocedure);i int;
 c text[]=array[
 $a$(v-array['estado','fecha_cobro','medio_pago','cobrado_por','vuelto','metadata']) is distinct from (o-array['estado','fecha_cobro','medio_pago','cobrado_por','vuelto','metadata'])$a$,
 $b$(v-array['estado','fecha_cobro','medio_pago','cobrado_por','vuelto','metadata',case when op='purchase.edit' then 'encargo' else 'metadata' end]) is distinct from (o-array['estado','fecha_cobro','medio_pago','cobrado_por','vuelto','metadata',case when op='purchase.edit' then 'encargo' else 'metadata' end])$b$,
 $a$'transfer.verify','transfer.revert','delivery.edit') and v is distinct from o then raise exception 'Operación inválida sobre venta cobrada.'$a$,
 $b$'transfer.verify','transfer.revert','delivery.edit') and (v-case when op='purchase.edit' then 'encargo' else '' end) is distinct from (o-case when op='purchase.edit' then 'encargo' else '' end) then raise exception 'Operación inválida sobre venta cobrada.'$b$];
begin
 for i in 1..array_length(c,1) by 2 loop
  if length(d)-length(replace(d,c[i],''))<>length(c[i]) then raise exception 'La regla de ventas cobradas no tiene el texto esperado: %',c[i];end if;
  d=replace(d,c[i],c[i+1]);
 end loop;
 execute d;
end $m$;
