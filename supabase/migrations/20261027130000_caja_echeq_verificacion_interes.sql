-- Correcciones de caja (27/10/2026):
-- 1) E-cheq como medio de pago separado del cheque físico; se trata como una transferencia (queda a acreditar).
-- 2) El dueño verifica cada medio de pago y cada transferencia al controlar el cierre.
-- 3) Interés por demora en pagos pendientes, solo con el permiso interesDemora.

-- 1) Medio de pago disponible en la configuración.
update public.configuracion_empresa
set medios_pago=medios_pago||'["E-cheq"]'::jsonb
where jsonb_typeof(medios_pago)='array' and not medios_pago ? 'E-cheq';

-- Toda regla del servidor que trata transferencias y billeteras también aplica al E-cheq.
do $migration$
declare f record; d text;
begin
 for f in select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='business_internal' and p.prosrc like '%''Transferencia'',''Billetera virtual / QR''%' and p.prosrc not like '%E-cheq%' loop
  d=pg_get_functiondef(f.oid);
  d=replace(d,'''Transferencia'',''Billetera virtual / QR''','''Transferencia'',''Billetera virtual / QR'',''E-cheq''');
  execute d;
 end loop;
end $migration$;

-- 2) Aprobar un cierre puede guardar la verificación de medios y transferencias.
do $migration$
declare d text=pg_get_functiondef('business_internal.guard_cash_record(text,jsonb,jsonb)'::regprocedure);
begin
 if position('''verificacion''' in d)=0 then
  if position('array[''obsControl'',''diferenciaControl'',''controladoPorId'',''controladoEn'']' in d)=0 then
   raise exception 'guard_cash_record no tiene la forma esperada';
  end if;
  d=replace(d,'array[''obsControl'',''diferenciaControl'',''controladoPorId'',''controladoEn'']','array[''obsControl'',''diferenciaControl'',''controladoPorId'',''controladoEn'',''verificacion'']');
  execute d;
 end if;
end $migration$;

-- 3) Permiso nuevo: lo reciben los roles que operan la caja de mostrador (el dueño lo tiene siempre).
update public.roles set acciones=array_append(acciones,'interesDemora')
where 'cajaPos'=any(acciones) and not 'interesDemora'=any(acciones);

create or replace function business_internal.require_late_interest_permission()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if coalesce(new.metadata->>'recargoTipo','')='demora' and (tg_op='INSERT' or new.metadata is distinct from old.metadata) then
  if not public.business_can('interesDemora') then
   raise exception 'Cobrar interés por demora requiere el permiso interesDemora.' using errcode='42501';
  end if;
  if new.metadata->>'interesDemora' is null or (new.metadata->>'interesDemora')::numeric<0 or (new.metadata->>'interesDemora')::numeric is distinct from new.recargo then
   raise exception 'El interés por demora debe coincidir con el recargo registrado.' using errcode='22023';
  end if;
 end if;
 return new;
end $$;
revoke all on function business_internal.require_late_interest_permission() from public,anon,authenticated;
drop trigger if exists require_late_interest_permission on public.venta_pagos;
create trigger require_late_interest_permission before insert or update on public.venta_pagos
for each row execute function business_internal.require_late_interest_permission();
