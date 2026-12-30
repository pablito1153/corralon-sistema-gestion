-- 24/12/2026 · Dos respuestas del cliente sobre Compras:
--  * El flete a veces viene en la boleta del proveedor y a veces no, con o sin IVA: se aclara en cada compra.
--    ordenes_compra.pago.fleteEn='boleta' y pago.fleteIvaPct (0, 10,5 o 21). Sin fleteEn, el flete se paga aparte (como hasta ahora).
--    En la boleta suma a la deuda (metadata.flete de la factura) y su IVA entra en el costo final de los artículos.
--  * El plazo del descuento por pagar a tiempo corre desde que llega TODA la mercadería, no desde la fecha de la compra.
--    La llegada la dice el propio stock: el último ingreso «Recepción OC-n».
-- Se publica junto con el sistema. Pruebas: supabase/tests/costo-compras.sql y supabase/tests/descuento-compras.sql.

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

-- Flete por unidad que entra en el costo. Si vino en la boleta con IVA, incluye ese IVA.
create or replace function business_internal.purchase_unit_freight(oc public.ordenes_compra,unit_cost numeric) returns numeric
language sql stable security definer set search_path='' as $$
 select round((case when oc.pago->>'fleteModo'='pct' then round(unit_cost*coalesce((oc.pago->>'fletePct')::numeric,0)/100,2)
  else coalesce(round(coalesce((oc.pago->>'flete')::numeric,0)/nullif((select sum(i.cantidad) from public.orden_compra_items i where i.orden_compra_id=oc.id),0),2),0) end)
  *(1+case when oc.pago->>'fleteEn'='boleta' then coalesce((oc.pago->>'fleteIvaPct')::numeric,0) else 0 end/100),2)
$$;

-- Corregir cómo vino el flete (mientras la factura está a confirmar) también corrige el costo.
select pg_temp.patch_function('business_internal.apply_purchase_costs(text)',array[
 $a$or c.after_value->'metadata'->>'ivaPct' is not distinct from c.before_value->'metadata'->>'ivaPct' then continue;end if;$a$,
 $b$or c.after_value->'metadata'->>'ivaPct' is not distinct from c.before_value->'metadata'->>'ivaPct'
   and c.after_value->'metadata'->'flete' is not distinct from c.before_value->'metadata'->'flete' then continue;end if;$b$,
 $a$final=round((d->>'costoNeto')::numeric*(1+vat/100)+(d->>'costoFlete')::numeric,2);$a$,
 $b$freight=business_internal.purchase_unit_freight(oc,(d->>'costoNeto')::numeric);final=round((d->>'costoNeto')::numeric*(1+vat/100)+freight,2);$b$,
 $a$d||jsonb_build_object('ivaPct',vat,'costoFinal',final)$a$,
 $b$d||jsonb_build_object('ivaPct',vat,'costoFlete',freight,'costoFinal',final)$b$]);

create or replace function business_internal.purchase_arrival(oc public.ordenes_compra) returns date
language sql stable security definer set search_path='' as $$
 select case when oc.estado='recibida' then coalesce((select max(m.fecha)::date from public.movimientos_stock m where m.tipo='ingreso' and m.observacion='Recepción OC-'||oc.numero),oc.fecha) end
$$;
select pg_temp.patch_function('business_internal.validate_purchase_discount(jsonb,text)',array[
 $a$::date>oc.fecha+days then$a$,$b$::date>business_internal.purchase_arrival(oc)+days then$b$,
 $a$to_char(oc.fecha+days,'DD/MM/YYYY')$a$,$b$to_char(business_internal.purchase_arrival(oc)+days,'DD/MM/YYYY')$b$]);
revoke all on all functions in schema business_internal from public,anon,authenticated;
