-- 23/12/2026 · Descuento por pagar una compra a tiempo (ej.: 5% pagando dentro de los 10 días).
--  * Se acuerda en la compra: ordenes_compra.pago.descuento = {"pct":5,"dias":10}, contado desde la fecha de la compra.
--  * Se concede recién al pagar: el pago que cancela la compra en término lleva, en la misma operación, una nota de crédito con
--    metadata.descuentoPagoId. Vencido el plazo no hay nada que cancelar: se debe el total.
--  * El servidor controla plazo, porcentaje, que la compra quede saldada y que el descuento se use una sola vez.
--  * Anular ese pago anula también su descuento: el contra-asiento es pago + descuento (metadata.descuentoAnulado).
-- Se publica junto con el sistema. ESTADO: verificada en una base local descartable (supabase/tests/descuento-compras.sql). Aplicada a producción el 23/12/2026.

create or replace function pg_temp.patch_function(signature text,replacements text[]) returns void language plpgsql as $$
declare d text=replace(pg_get_functiondef(signature::regprocedure),E'\r','');i int;a text;b text;
begin
 for i in 1..array_length(replacements,1) by 2 loop
  a=replace(replacements[i],E'\r','');b=replace(replacements[i+1],E'\r','');
  if position(a in d)=0 then raise exception 'Patrón no encontrado en %: %',signature,a;end if;
  if (length(d)-length(replace(d,a,'')))<>length(a) then raise exception 'Patrón ambiguo (aparece más de una vez) en %: %',signature,a;end if;
  d=replace(d,a,b);
 end loop;
 execute d;
end $$;

create or replace function business_internal.validate_purchase_discount(note jsonb,operation text) returns void language plpgsql security definer set search_path='' as $$
declare pay jsonb;oc public.ordenes_compra;pct numeric;days integer;invoiced numeric;balance numeric;
begin
 if operation<>'provider.pay' then raise exception 'El descuento por pago a tiempo se registra junto con el pago.' using errcode='42501';end if;
 select c.after_value into pay from business_internal.changed_records('movimientos_proveedor') c
  where c.before_value is null and c.record_id=note->'metadata'->>'descuentoPagoId' and c.after_value->>'tipo'='pago';
 if pay is null or note->>'oc_id' is null or pay->>'oc_id' is distinct from note->>'oc_id' or pay->>'proveedor_id' is distinct from note->>'proveedor_id' then
  raise exception 'El descuento corresponde al pago de la misma compra.' using errcode='42501';end if;
 select * into oc from public.ordenes_compra where id=note->>'oc_id';
 pct=(oc.pago->'descuento'->>'pct')::numeric;days=(oc.pago->'descuento'->>'dias')::integer;
 if oc.estado='cancelada' or pct is null or days is null or pct<=0 or pct>=100 or days<0 then raise exception 'La compra no tiene un descuento por pago a tiempo.' using errcode='42501';end if;
 if (clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date>oc.fecha+days then raise exception 'El plazo del descuento venció el %: se debe el total.',to_char(oc.fecha+days,'DD/MM/YYYY') using errcode='22023';end if;
 if exists(select 1 from public.movimientos_proveedor m where m.oc_id=oc.id and m.tipo='nota_credito' and m.id<>note->>'id' and m.metadata ? 'descuentoPagoId'
   and not exists(select 1 from public.movimientos_proveedor x where x.tipo='reverso_pago' and x.metadata->>'anulaPagoId'=m.metadata->>'descuentoPagoId')) then
  raise exception 'El descuento de esta compra ya se aplicó.' using errcode='23505';end if;
 select coalesce(sum(m.total) filter (where m.tipo='factura'),0),coalesce(sum(case when m.tipo in('factura','reverso_pago') then m.total else -m.total end),0)
  into invoiced,balance from public.movimientos_proveedor m where m.oc_id=oc.id;
 if (note->>'total')::numeric>round(invoiced*pct/100,2)+0.01 then raise exception 'El descuento supera el % %% acordado en la compra.',pct using errcode='22023';end if;
 if abs(balance)>0.01 then raise exception 'El descuento corresponde solo si el pago cancela toda la compra.' using errcode='22023';end if;
end $$;

select pg_temp.patch_function('business_internal.validate_provider_operations(text)',array[
 $a$   if p->>'oc_id' is null or coalesce(business_internal.operation_after('ordenes_compra',p->>'oc_id')->>'estado','')<>'cancelada' then$a$,
 $b$   if p->'metadata' ? 'descuentoPagoId' then perform business_internal.validate_purchase_discount(p,operation);
   elsif p->>'oc_id' is null or coalesce(business_internal.operation_after('ordenes_compra',p->>'oc_id')->>'estado','')<>'cancelada' then$b$]);

select pg_temp.patch_function('business_internal.validate_void_operations(text,jsonb)',array[
 $a$(v->>'total')::numeric is distinct from (pay->>'total')::numeric or v->>'oc_id'$a$,
 $b$(v->>'total')::numeric is distinct from (pay->>'total')::numeric+business_internal.payment_discount(pay->>'id')
     or coalesce((v->'metadata'->>'descuentoAnulado')::numeric,0) is distinct from business_internal.payment_discount(pay->>'id') or v->>'oc_id'$b$]);

create or replace function business_internal.payment_discount(payment_id text) returns numeric language sql stable security definer set search_path='' as $$
 select coalesce(sum(m.total),0) from public.movimientos_proveedor m where m.tipo='nota_credito' and m.metadata->>'descuentoPagoId'=payment_id
$$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
