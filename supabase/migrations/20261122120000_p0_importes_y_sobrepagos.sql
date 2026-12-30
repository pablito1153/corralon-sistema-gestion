-- P0 de la auditoría del 22/11/2026 (B1, B2, B4).
-- Protecciones del lado del servidor para importes de adelantos y pagos a proveedores.
-- ESTADO: escrita y revisada, NO aplicada a ninguna base. Antes de aplicar, ejecutar
-- supabase/tests/p0-importes-sobrepagos.sql en una base descartable (ver docs/P0-ETAPA-1.md).

-- 1) Topes de importe. Un adelanto ANULADO queda exento (si no, un registro histórico fuera de tope no podría anularse nunca:
--    el CHECK se evalúa también al actualizar) y el reverso de un pago no lleva tope propio (su importe debe ser idéntico al del
--    pago que anula, ya validado). Solo el servidor puede marcar 'anulado' (operación payroll.advance.void, ver 20261122130000).
--    Importes: NOT VALID: se exigen en toda fila nueva o modificada, pero no validan ni reescriben
--    el histórico (hay registros QA anteriores que no cumplen y no se tocan acá).
alter table public.adelantos_sueldo
  add constraint adelantos_sueldo_monto_razonable check (monto>0 and (monto<=50000000 or metadata ? 'anulado')) not valid;
alter table public.movimientos_proveedor
  add constraint movimientos_proveedor_pago_razonable check (tipo<>'pago' or (total>0 and total<=50000000)) not valid;

-- 2) Un pago que deja al proveedor con saldo a favor solo se acepta si la persona lo confirmó.
--    El cliente declara la confirmación en operation_context.sobrepagoConfirmado; el servidor calcula el saldo.
--    Los cambios ya están aplicados cuando corre la validación, así que una factura y su pago en el mismo
--    guardado se compensan correctamente. Mismo criterio que el cliente: factura y reverso de pago suman; pago y nota de crédito restan.
--    Se parchea la definición vigente (otras migraciones ya la modificaron) en lugar de reemplazarla entera.
do $migration$
declare src text; args text; marker_loop constant text=' for r in select * from business_internal.changed_records(''movimientos_proveedor'') where after_value is not null loop'; marker_end constant text=E' end loop;\nend';
begin
 select p.prosrc into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_provider_operations';
 if src is null
    or position('declare r record;p jsonb;' in src)=0
    or (length(src)-length(replace(src,marker_loop,'')))<>length(marker_loop)
    or (length(src)-length(replace(src,marker_end,'')))<>length(marker_end)
 then raise exception 'validate_provider_operations no tiene la forma esperada';end if;
 src=replace(src,'declare r record;p jsonb;','declare r record;p jsonb;ctx jsonb;balance numeric;');
 src=replace(src,marker_loop,E' ctx=coalesce(nullif(current_setting(''peuser.operation_context'',true),'''')::jsonb,''{}''::jsonb);\n'||marker_loop);
 src=replace(src,marker_end,$add$ end loop;
 for r in select distinct c.after_value->>'proveedor_id' as provider_id from business_internal.changed_records('movimientos_proveedor') c
          where c.before_value is null and c.after_value->>'tipo'='pago' loop
  select coalesce(sum(case when m.tipo in('factura','reverso_pago') then m.total else -m.total end),0) into balance from public.movimientos_proveedor m where m.proveedor_id=r.provider_id;
  if balance<-0.01 and coalesce(ctx->>'sobrepagoConfirmado','')<>'true' then
   raise exception 'El pago supera la deuda con el proveedor. Confirmá el sobrepago para registrarlo como saldo a favor.' using errcode='22023';
  end if;
 end loop;
end$add$);
 select pg_get_function_identity_arguments(p.oid) into args from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_provider_operations';
 execute format('create or replace function business_internal.validate_provider_operations(%s) returns void language plpgsql security definer set search_path to %L as %L',args,'',src);
end $migration$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
