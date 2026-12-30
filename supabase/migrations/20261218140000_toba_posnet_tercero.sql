-- 18/12/2026 · POSNET TOBA como medio de pago propio («TOBA»), separado de «Tarjeta».
-- Contexto confirmado por el cliente:
--  * TOBA es proveedor de Peuser y presta su POSNET. Lo que se cobra por ese POSNET lo cobra y lo factura TOBA
--    directamente al consumidor final: NO entra a la caja ni a los bancos de Peuser.
--  * Cada tarjeta y plan TOBA tiene su % de recargo (Configuración › POSNET TOBA, en configuracion_empresa.metadata).
--  * La liquidación posterior de TOBA no está confirmada: no se calcula nada ni se generan movimientos automáticos
--    (tampoco se descuenta la deuda con TOBA como proveedor).
-- Qué cambia en el servidor:
--  1) movimientos_caja acepta el medio «TOBA» solo en cobros de venta o de pedido, con la ficha histórica (metadata.toba
--     versión 2), el número de cupón y los importes coherentes (total procesado = importe original + recargo).
--  2) El corte de caja lo informa como «No dinerario» (igual que cuenta corriente): no suma al efectivo ni a los
--     medios a verificar.
--  3) Cancelar un pedido por encargo exige el reintegro de caja solo por lo que entró a la caja: lo cobrado por TOBA se
--     anula en el POSNET TOBA. Una devolución con «Anulación en el POSNET TOBA» no puede superar lo que cobró TOBA.
-- Compatible con los datos existentes: no toca filas; los cobros anteriores con «Tarjeta» (planes llamados TOBA) siguen igual.
-- ESTADO: verificada en una base local descartable (supabase/tests/toba-posnet.sql). NO aplicada a producción.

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

-- 1) Medio «TOBA» en los cobros.
select pg_temp.patch_function('business_internal.validate_payment_links(text)',array[
$o$'Nota de crédito') then raise exception 'Medio de pago inválido.' using errcode='22023';end if;$o$,
$n$'Nota de crédito','TOBA') then raise exception 'Medio de pago inválido.' using errcode='22023';end if;
   if medium='TOBA' and (m->>'tipo' not in('venta','cobro_pedido') or coalesce(m->'metadata'->'toba'->>'version','')<>'2'
     or btrim(coalesce(m->>'cupon',''))='' or btrim(coalesce(m->'metadata'->'toba'->>'tarjeta',''))='' or btrim(coalesce(m->'metadata'->'toba'->>'planId',''))=''
     or not business_internal.finite_amount(coalesce((m->>'recargo')::numeric,0),true) or coalesce((m->>'recargo')::numeric,0)<0
     or (m->'metadata'->'toba'->>'importeOriginal')::numeric is distinct from amount
     or (m->'metadata'->'toba'->>'recargo')::numeric is distinct from coalesce((m->>'recargo')::numeric,0)
     or (m->'metadata'->'toba'->>'total')::numeric is distinct from amount+coalesce((m->>'recargo')::numeric,0)) then
    raise exception 'El cobro por el POSNET TOBA exige tarjeta, plan, número de cupón e importes coherentes, y solo se usa para cobrar ventas o pedidos.' using errcode='22023';
   end if;$n$]);

-- 2) En el corte de caja, TOBA es no dinerario (lo cobra TOBA, no Peuser).
select pg_temp.patch_function('business_internal.cash_session_snapshot(jsonb)',array[
$o$status=case when medium in('Cuenta corriente','Saldo a favor','Nota de crédito') then 'No dinerario'$o$,
$n$status=case when medium in('Cuenta corriente','Saldo a favor','Nota de crédito','TOBA') then 'No dinerario'$n$,
$o$e.medio in('Cuenta corriente','Saldo a favor','Nota de crédito') no_dinerario$o$,
$n$e.medio in('Cuenta corriente','Saldo a favor','Nota de crédito','TOBA') no_dinerario$n$]);

-- 3) Cancelaciones y devoluciones de lo cobrado por TOBA: sin reintegro desde la caja de Peuser.
select pg_temp.patch_function('business_internal.validate_sale_operations(text)',array[
$o$   if abs(linked-paid)>0.01 then raise exception 'La cancelación debe registrar el reintegro exacto.' using errcode='22023';end if;$o$,
$n$   select linked+coalesce(sum(monto),0) into linked from public.pedido_venta_pagos where pedido_numero=r.record_id::bigint and medio='TOBA';
   if abs(linked-paid)>0.01 then raise exception 'La cancelación debe registrar el reintegro exacto.' using errcode='22023';end if;$n$,
$o$then raise exception 'Total de nota de crédito inválido.' using errcode='22023';end if;$o$,
$n$then raise exception 'Total de nota de crédito inválido.' using errcode='22023';end if;
  if r.after_value->'metadata'->>'medioReintegro'='TOBA' and (r.after_value->>'total')::numeric>
     (select coalesce(sum(p.monto),0) from public.venta_pagos p where p.venta_numero=(s->>'numero')::bigint and p.medio='TOBA')
     -(select coalesce(sum(h.total),0) from public.notas_credito h where h.pedido_numero=(s->>'numero')::bigint and h.id<>r.record_id and h.metadata->>'medioReintegro'='TOBA')+0.01 then
   raise exception 'La anulación en el POSNET TOBA no puede superar lo que cobró TOBA en esa venta.' using errcode='22023';
  end if;$n$]);

revoke all on all functions in schema business_internal from public,anon,authenticated;
