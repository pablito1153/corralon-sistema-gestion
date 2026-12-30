-- P0 · R31 (decisión del cliente): reclamar un faltante de transferencia carga OBLIGATORIAMENTE ese importe en la cuenta
-- corriente del cliente del documento. El importe lo fija el servidor (diferencia registrada al acreditar, nunca el cliente);
-- un sobrante no se reclama; sin cliente identificable no hay reclamo. No pasa por el límite de crédito (recupera lo no
-- cobrado, igual que un rechazo). El reclamo y su cargo viajan en la misma operación atómica; el estado abierta→en_reclamo
-- ocurre una sola vez bajo el bloqueo global, así que ni los reintentos ni otro request_id pueden duplicar el cargo.
-- Parche idempotente sobre el código vigente.
do $migration$
declare src text;args text;
 a1 text:=$p$if operation in('cheque.manage','transfer.verify') then$p$;
 b1 text:=$p$if operation in('cheque.manage','transfer.verify','transfer.resolve') then$p$;
 a2 text:=$p$   if amount is distinct from expected_value then raise exception 'La deuda que se vuelve a cargar$p$;
 b2 text:=$p$   if operation='transfer.resolve' then
    select coalesce(sum(-(x.after_value->'metadata'->'diferencia'->>'diferencia')::numeric),0) into expected_value from business_internal.changed_records('movimientos_caja') x
     where x.before_value->'metadata'->'diferencia'->>'estado'='abierta' and x.after_value->'metadata'->'diferencia'->>'estado'='en_reclamo' and (x.after_value->'metadata'->'diferencia'->>'diferencia')::numeric<0 and (
      (x.after_value->>'tipo'='cobro_cc' and x.after_value->'metadata'->>'clienteId'=cc.id)
      or (x.after_value->>'tipo'='venta' and exists(select 1 from public.ventas v where v.numero=(x.after_value->>'pedido_numero')::bigint and v.cliente_id=cc.id))
      or (x.after_value->>'tipo'='cobro_pedido' and exists(select 1 from public.pedidos_venta v where v.numero=(x.after_value->>'pedido_venta_numero')::bigint and v.cliente_id=cc.id)));
   end if;
   if amount is distinct from expected_value then raise exception 'La deuda que se vuelve a cargar$p$;
 -- Cada reclamo exige su cargo exacto (aunque el cliente no envíe ninguna fila de cuenta corriente).
 a3 text:=$p$ -- Account deltas must match actual payments, debit applications or authorized compensation.$p$;
 b3 text:=$p$ if operation='transfer.resolve' then
  for r in select * from business_internal.changed_records('movimientos_caja') x where x.before_value->'metadata'->'diferencia'->>'estado'='abierta' and x.after_value->'metadata'->'diferencia'->>'estado'='en_reclamo' loop
   if (r.after_value->'metadata'->'diferencia'->>'diferencia')::numeric>=0 then raise exception 'Solo se reclama un faltante: un sobrante no genera deuda.' using errcode='22023';end if;
   select case r.after_value->>'tipo'
     when 'cobro_cc' then r.after_value->'metadata'->>'clienteId'
     when 'venta' then (select v.cliente_id from public.ventas v where v.numero=(r.after_value->>'pedido_numero')::bigint)
     when 'cobro_pedido' then (select v.cliente_id from public.pedidos_venta v where v.numero=(r.after_value->>'pedido_venta_numero')::bigint) end into s_client;
   if s_client is null then raise exception 'No se puede reclamar: la transferencia no tiene un cliente identificable.' using errcode='22023';end if;
   if (select count(*) from business_internal.changed_records('cuenta_corriente_movimientos') x where x.before_value is null and x.after_value->>'cliente_id'=s_client and x.after_value->>'tipo'='venta'
        and (x.after_value->>'monto')::numeric=-(r.after_value->'metadata'->'diferencia'->>'diferencia')::numeric)<1 then
    raise exception 'El reclamo de un faltante necesita exactamente su cargo en la cuenta corriente del cliente.' using errcode='42501';end if;
  end loop;
 end if;
 -- Account deltas must match actual payments, debit applications or authorized compensation.$p$;
begin
 select p.prosrc into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
 if position('s_client' in src)>0 then null;
 else
  if position(a1 in src)=0 or position(a2 in src)=0 or position(a3 in src)=0 then raise exception 'validate_payment_links (reclamo) no tiene la forma esperada';end if;
  src=replace(replace(replace(src,a1,b1),a2,b2),a3,b3);
  -- declara la variable local nueva junto a las existentes
  if position('declare ' in src)=0 then raise exception 'validate_payment_links sin declare';end if;
  src=regexp_replace(src,'declare ','declare s_client text;',1,1);
  select pg_get_function_identity_arguments(p.oid) into args from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
  execute format('create or replace function business_internal.validate_payment_links(%s) returns void language plpgsql security definer set search_path to %L as %L',args,'',src);
 end if;
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='operation_table_allowed';
 if position('"transfer.resolve":["movimientos_caja","cuenta_corriente_movimientos"]' in src)=0 then
  if position('"transfer.resolve":["movimientos_caja"]' in src)=0 then raise exception 'operation_table_allowed (reclamo) no tiene la forma esperada';end if;
  execute replace(src,'"transfer.resolve":["movimientos_caja"]','"transfer.resolve":["movimientos_caja","cuenta_corriente_movimientos"]');
 end if;
end $migration$;
