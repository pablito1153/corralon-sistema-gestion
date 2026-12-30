-- 1) Cambio de código: en un trigger BEFORE las columnas generadas todavía no se calcularon
--    (venta_items.producto_codigo llega en NULL), así que no se comparan.
create or replace function business_internal.valid_product_rename(model_table text, old_row jsonb, new_row jsonb, old_code text, new_code text)
returns boolean language plpgsql stable set search_path to '' as $function$
declare expected_value jsonb=business_internal.rename_product_record(model_table,old_row,old_code,new_code);k text;
begin
 -- The established routine renames physical references and JSON snapshots in separate statements.
 -- Each changed field must equal its exact mechanical rewrite; all other fields remain intact.
 for k in select jsonb_object_keys(business_internal.record_value(new_row)) loop
  if exists(select 1 from pg_catalog.pg_attribute a where a.attrelid=('public.'||quote_ident(model_table))::regclass and a.attname=k and a.attgenerated<>'') then continue;end if;
  if business_internal.record_value(old_row)->k is distinct from business_internal.record_value(new_row)->k and
     business_internal.record_value(expected_value)->k is distinct from business_internal.record_value(new_row)->k then return false;end if;
 end loop;
 return true;
end $function$;

-- 2) Rechazar un cheque vuelve a cargar su importe en la cuenta del cliente, y una transferencia
--    de pago a cuenta que no impactó devuelve la deuda: ambas operaciones agregan un movimiento.
do $migration$
declare src text; args text;
begin
 select p.prosrc into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='operation_table_allowed';
 if position('"cheque.manage":["cheques"]' in src)=0 or position('"transfer.verify":["movimientos_caja",' in src)=0 then raise exception 'operation_table_allowed no tiene la forma esperada';end if;
 src=replace(src,'"cheque.manage":["cheques"]','"cheque.manage":["cheques","cuenta_corriente_movimientos"]');
 src=replace(src,'"transfer.verify":["movimientos_caja",','"transfer.verify":["movimientos_caja","cuenta_corriente_movimientos",');
 execute format('create or replace function business_internal.operation_table_allowed(operation text, model_table text) returns boolean language sql immutable set search_path to %L as %L','',src);

 select p.prosrc into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
 if (length(src)-length(replace(src,'  if operation=''account.compensate'' then','')))/length('  if operation=''account.compensate'' then')<>1 then raise exception 'validate_payment_links no tiene la forma esperada';end if;
 src=replace(src,'  if operation=''account.compensate'' then',
$add$  if operation in('cheque.manage','transfer.verify') then
   if exists(select 1 from business_internal.changed_records('cuenta_corriente_movimientos') x where x.after_value->>'cliente_id'=cc.id and (x.before_value is not null or x.after_value->>'tipo'<>'venta')) then raise exception 'Solo se vuelve a cargar la deuda del cliente.' using errcode='42501';end if;
   select coalesce(sum((x.after_value->>'monto')::numeric),0) into amount from business_internal.changed_records('cuenta_corriente_movimientos') x where x.before_value is null and x.after_value->>'cliente_id'=cc.id;
   if operation='cheque.manage' then
    select coalesce(sum((c.after_value->>'monto')::numeric),0) into expected_value from business_internal.changed_records('cheques') c
     where c.before_value is not null and c.after_value->>'estado'='rechazado' and c.before_value->>'estado'<>'rechazado' and c.after_value->>'cliente_id'=cc.id;
   else
    select coalesce(sum((x.after_value->>'monto')::numeric),0) into expected_value from business_internal.changed_records('movimientos_caja') x
     where x.before_value->>'acreditacion'='pendiente' and x.after_value->>'acreditacion'='rechazada' and x.after_value->>'tipo'='cobro_cc' and x.after_value->'metadata'->>'clienteId'=cc.id;
   end if;
   if amount is distinct from expected_value then raise exception 'La deuda que se vuelve a cargar debe coincidir con el cheque rechazado o la transferencia que no impactó.' using errcode='42501';end if;
   continue;
  end if;
  if operation='account.compensate' then$add$);
 select pg_get_function_identity_arguments(p.oid) into args from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
 execute format('create or replace function business_internal.validate_payment_links(%s) returns void language plpgsql security definer set search_path to %L as %L',args,'',src);
end $migration$;
