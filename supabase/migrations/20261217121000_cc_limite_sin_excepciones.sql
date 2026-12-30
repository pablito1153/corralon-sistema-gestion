-- 17/12/2026 · Decisión del dueño: nadie vende en cuenta corriente por encima del límite del cliente, tampoco el Dueño
-- ni el Administrador general. Para venderle más, primero se sube el límite (o se cobra de contado).
-- Reemplaza la autorización con motivo de 20261201120000_p0_cc_limite_exceso; el registro histórico
-- public.cc_excesos_autorizados queda como está (solo lectura).
create or replace function business_internal.cc_check_limit(client_id text) returns void
language plpgsql security definer set search_path='' as $$
declare lim numeric;bal numeric;delta numeric;
begin
 -- Fila del cliente bloqueada: una modificación de límite o una venta concurrente espera a esta operación.
 select limite_credito into lim from public.clientes where id=client_id for update;
 if coalesce(lim,0)<=0 then raise exception 'Cuenta corriente no habilitada o límite excedido.' using errcode='42501';end if;
 select coalesce(sum(case when x.tipo='venta' then x.monto else -x.monto end),0) into bal from public.cuenta_corriente_movimientos x where x.cliente_id=client_id;
 select coalesce(sum(case when x.after_value->>'tipo'='venta' then (x.after_value->>'monto')::numeric else -(x.after_value->>'monto')::numeric end),0) into delta
  from business_internal.changed_records('cuenta_corriente_movimientos') x where x.before_value is null and x.after_value->>'cliente_id'=client_id;
 -- Pagos y operaciones que no aumentan la deuda, o que la dejan dentro del límite: permitidas.
 if delta<=0 or bal<=lim then return;end if;
 raise exception 'La operación supera el límite de cuenta corriente del cliente. Subí el límite del cliente o cobrá de contado.' using errcode='42501';
end $$;
revoke all on function business_internal.cc_check_limit(text) from public,anon,authenticated;
