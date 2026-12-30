-- Rollback de 20261202120000_p4_cc_numero_por_cuenta (solo quita la numeración; no toca movimientos).
begin;
drop trigger if exists cc_asignar_numero on public.cuenta_corriente_movimientos;
drop function if exists business_internal.cc_asignar_numero();
drop index if exists public.cuenta_corriente_movimientos_cliente_numero_uidx;
alter table public.cuenta_corriente_movimientos drop column if exists numero;
commit;
