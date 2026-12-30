-- 18/12/2026 · Control de cierres: un cierre de caja rendido solo lo modifica el Dueño.
-- Pedido del cliente: «que los controles de cierre cargados no se puedan cambiar por el vendedor ni el cajero, que el dueño
-- solo pueda modificar las cajas».
--  * La aprobación final (cash.approve) exige, además de cierreFinalCaja, ser el Dueño.
--  * El ajuste de rendición (cash.adjust) pasa a ser exclusivo del Dueño (antes también el Administrador general).
--  * Sin cambios: la rendición original y su corte siguen inmodificables; verificar una transferencia solo agrega el evento de
--    conciliación al cierre (la caja se muestra actualizada con lo que impactó o no después, sin reescribir el corte original).
-- Compatible con los datos existentes: no toca filas.
-- ESTADO: verificada en una base local descartable (supabase/tests/p0-cierres-transferencias.sql, actualizada). NO aplicada a producción.

create or replace function pg_temp.patch_function(signature text,replacements text[]) returns void language plpgsql as $$
declare d text=pg_get_functiondef(signature::regprocedure);i int;
begin
 for i in 1..array_length(replacements,1) by 2 loop
  if position(replacements[i] in d)=0 then raise exception 'Patrón no encontrado en %: %',signature,replacements[i];end if;
  if (length(d)-length(replace(d,replacements[i],'')))<>length(replacements[i]) then raise exception 'Patrón ambiguo (aparece más de una vez) en %: %',signature,replacements[i];end if;
  d=replace(d,replacements[i],replacements[i+1]);
 end loop;
 execute d;
end $$;

select pg_temp.patch_function('business_internal.guard_cash_record(text,jsonb,jsonb)',array[
$o$or not public.business_can('cierreFinalCaja') then raise exception 'La aprobación final requiere un cierre pendiente y cierreFinalCaja.' using errcode='42501';end if;$o$,
$n$or not public.business_can('cierreFinalCaja') then raise exception 'La aprobación final requiere un cierre pendiente y cierreFinalCaja.' using errcode='42501';end if;
   if not exists(select 1 from public.perfiles p where p.id=auth.uid() and p.activo and p.rol_id='dueno') then raise exception 'Solo el Dueño controla y cierra definitivamente una caja.' using errcode='42501';end if;$n$]);

select pg_temp.patch_function('business_internal.guard_cierre_event(text,jsonb,jsonb)',array[
$o$if not public.business_can('cajaAjustarRendicion') or rol not in('dueno','admin_general') then raise exception 'Solo el Dueño o el Administrador general pueden ajustar una rendición.' using errcode='42501';end if;$o$,
$n$if not public.business_can('cajaAjustarRendicion') or rol<>'dueno' then raise exception 'Solo el Dueño puede ajustar una rendición.' using errcode='42501';end if;$n$]);

revoke all on all functions in schema business_internal from public,anon,authenticated;
