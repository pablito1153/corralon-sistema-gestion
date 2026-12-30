-- Un cheque solo avanza por caminos válidos. Evita acreditar dos veces, rechazar un cheque ya
-- acreditado (y duplicar la deuda del cliente) o volver atrás desde un estado final.
--   en_cartera -> depositado | endosado
--   depositado -> acreditado | rechazado
--   emitido    -> debitado   | anulado
-- Los estados finales (acreditado, rechazado, endosado, debitado, anulado) no cambian.
-- Error común (P0001): no es un conflicto de revisión ni 40001, así que no se reintenta.
create or replace function business_internal.guard_cheque_transition()
returns trigger language plpgsql set search_path to '' as $function$
begin
 if old.estado is not distinct from new.estado then return new; end if;
 if (old.estado='en_cartera' and new.estado in ('depositado','endosado'))
 or (old.estado='depositado' and new.estado in ('acreditado','rechazado'))
 or (old.estado='emitido' and new.estado in ('debitado','anulado')) then
  return new;
 end if;
 raise exception 'El cheque no puede pasar de "%" a "%".',old.estado,new.estado;
end $function$;

revoke all on function business_internal.guard_cheque_transition() from public,anon,authenticated;

drop trigger if exists guard_cheque_transition on public.cheques;
create trigger guard_cheque_transition before update of estado on public.cheques
 for each row execute function business_internal.guard_cheque_transition();
