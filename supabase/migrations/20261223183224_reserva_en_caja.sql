-- 23/12/2026 · El stock se reserva al enviar el ticket a Caja y se descuenta cuando se confirma el cobro (reemplaza la regla del
-- 27/10/2026, que descontaba al retirar).
--  * Reserva: no se guarda ningún dato aparte. Un ticket «esperando_cobro» reserva sus artículos en su sucursal; al cobrarse o
--    cancelarse la reserva desaparece sola. Entre tickets tiene prioridad el que se envió primero (número menor).
--  * Emisión: un retiro sin stock libre se rechaza (otro ticket pudo reservarlo un instante antes).
--  * Cobro: descuenta también lo que retira el cliente. Las entregas nuevas ya no llevan metadata.reservado.
--  * Lo cobrado antes de este cambio y sin retirar conserva su reserva y se descuenta al retirar (delivery.stock), como hasta ahora.
-- Se publica junto con el sistema: un sistema anterior no puede cobrar retiros contra esta base.
-- ESTADO: verificada en una base local descartable (supabase/tests/reserva-en-caja.sql). Aplicada a producción el 23/12/2026.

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

create index if not exists ventas_esperando_cobro_idx on public.ventas(sucursal,numero) where estado='esperando_cobro';

-- Reservado por tickets sin cobrar; con before_ticket, solo por los anteriores a ese ticket.
create or replace function business_internal.ticket_reserved_stock(product_code text,branch text,before_ticket bigint) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce(sum(case when i.es_combo then i.cantidad*(select coalesce(sum((c->>'cantidad')::numeric),0) from jsonb_array_elements(coalesce(i.componentes,'[]')) c where c->>'codigo'=product_code)
   when i.codigo=product_code then i.cantidad else 0 end),0)
 from public.ventas v join public.venta_items i on i.venta_numero=v.numero
 where v.estado='esperando_cobro' and v.sucursal=branch and (before_ticket is null or v.numero<before_ticket)
$$;
-- Stock libre = físico - acopios pendientes - retiros cobrados con la regla anterior - tickets sin cobrar.
create or replace function business_internal.free_stock_before(product_code text,branch text,before_ticket bigint) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce((business_internal.operation_before('stock_sucursal',s.id)->>'cantidad')::numeric,0)-
  coalesce((select sum(greatest(0,(business_internal.operation_before('acopio_materiales',m.id)->>'comprado')::numeric-(business_internal.operation_before('acopio_materiales',m.id)->>'retirado')::numeric))
   from public.acopio_materiales m join public.acopios a on a.id=m.acopio_id
   where m.codigo=product_code and a.sucursal=branch and business_internal.operation_before('acopios',a.id) is not null),0)-
  coalesce((select sum(greatest(0,(business_internal.operation_before('entregas',e.id)->'metadata'->'reservado'->>product_code)::numeric))
   from public.entregas e
   where e.sucursal=branch and e.metadata->'reservado' ? product_code),0)-
  business_internal.ticket_reserved_stock(product_code,branch,before_ticket)
 from (select coalesce((select id from public.stock_sucursal where producto_codigo=product_code and sucursal=branch),jsonb_build_array(product_code,branch)::text) id) s
$$;
create or replace function business_internal.free_stock_before(product_code text,branch text) returns numeric
language sql stable security definer set search_path='' as $$ select business_internal.free_stock_before(product_code,branch,null::bigint) $$;
-- Cuánto de cada artículo se lleva el cliente (todo en un retiro; en un reparto, lo marcado «Se retira»).
create or replace function business_internal.sale_pickup_quantity(sale_number bigint,product_code text,modality text) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce(sum(case when i.es_combo then i.cantidad*(select coalesce(sum((c->>'cantidad')::numeric),0) from jsonb_array_elements(coalesce(i.componentes,'[]')) c where c->>'codigo'=product_code)
   when i.codigo=product_code then i.cantidad else 0 end),0)
 from public.venta_items i where i.venta_numero=sale_number and modality is distinct from 'acopio'
  and (modality is distinct from 'reparto' or coalesce((i.metadata->>'retira')::boolean,i.metadata->>'despacho'='mostrador',false))
$$;

select pg_temp.patch_function('business_internal.validate_stock_operation(text)',array[
 -- Emitir: lo que se retira tiene que estar libre. Convertir un presupuesto sin pasar por Punto de venta conserva su aviso previo.
 $a$ elsif operation='sale.collect' then
  for r in select * from business_internal.changed_records('ventas') loop$a$,
 $b$ elsif operation='sale.prepare' then
  for r in select * from business_internal.changed_records('ventas') where before_value is null and after_value->>'estado'='esperando_cobro' loop
   if exists(select 1 from business_internal.changed_records('presupuestos')) and r.after_value->'metadata'->>'presupuestoNumero' is null then continue;end if;
   for x in select * from business_internal.sale_materials(r.record_id::bigint) loop
    if exists(select 1 from public.productos p where p.codigo=x.codigo and p.por_encargo) and
     not exists(select 1 from public.venta_items i where i.venta_numero=r.record_id::bigint and i.codigo=x.codigo and coalesce((i.metadata->>'ventaStock')::boolean,false)) then continue;end if;
    q=business_internal.sale_pickup_quantity(r.record_id::bigint,x.codigo,r.after_value->>'modalidad');
    if q>greatest(0,business_internal.free_stock_before(x.codigo,r.after_value->>'sucursal',r.record_id::bigint)) then
     raise exception 'Ya no hay stock libre de %: otro pedido lo reservó. Revisá la cantidad o elegí reparto o acopio.',coalesce((select nombre from public.productos where codigo=x.codigo),x.codigo) using errcode='22023';
    end if;
   end loop;
  end loop;
 elsif operation='sale.collect' then
  for r in select * from business_internal.changed_records('ventas') loop$b$,
 $a$    if assigned or r.after_value->>'modalidad'='reparto' then q=least(q,greatest(0,business_internal.free_stock_before(x.codigo,branch)));end if;$a$,
 $b$    if assigned or r.after_value->>'modalidad'='reparto' then q=least(q,greatest(0,business_internal.free_stock_before(x.codigo,branch,r.record_id::bigint)));end if;$b$,
 $a$    if not assigned and (r.after_value->>'modalidad'='retiro' or exists(select 1 from public.venta_items i where i.venta_numero=r.record_id::bigint and coalesce((i.metadata->>'retira')::boolean,i.metadata->>'despacho'='mostrador')
      and (i.codigo=x.codigo or (i.es_combo and exists(select 1 from jsonb_array_elements(coalesce(i.componentes,'[]')) c where c->>'codigo'=x.codigo))))) then
     select coalesce(sum((e.after_value->'metadata'->'reservado'->>x.codigo)::numeric),0) into held from business_internal.changed_records('entregas') e where e.before_value is null and e.after_value->>'pedido_numero'=r.record_id;
     if round(held,2)<>round(x.cantidad,2) then raise exception 'Lo que se retira en mostrador queda reservado completo hasta el retiro.' using errcode='42501';end if;
     if x.cantidad>greatest(0,business_internal.free_stock_before(x.codigo,branch)) then raise exception 'El stock está comprometido o es insuficiente.' using errcode='42501';end if;
     q=0;
    end if;$a$,
 $b$    -- Lo que se lleva el cliente se descuenta al cobrar y tiene que estar completo.
    if not assigned and business_internal.sale_pickup_quantity(r.record_id::bigint,x.codigo,r.after_value->>'modalidad')>greatest(0,business_internal.free_stock_before(x.codigo,branch,r.record_id::bigint)) then
     raise exception 'El stock está comprometido o es insuficiente.' using errcode='42501';
    end if;$b$,
 $a$   if exists(select 1 from business_internal.changed_records('entregas') e cross join jsonb_object_keys(coalesce(e.after_value->'metadata'->'reservado','{}')) k
     where e.before_value is null and e.after_value->>'pedido_numero'=r.record_id and (k not in(select m.codigo from business_internal.sale_materials(r.record_id::bigint) m) or (r.after_value->>'modalidad' is distinct from 'retiro' and not exists(select 1 from public.venta_items i where i.venta_numero=r.record_id::bigint and coalesce((i.metadata->>'retira')::boolean,i.metadata->>'despacho'='mostrador')
      and (i.codigo=k or (i.es_combo and exists(select 1 from jsonb_array_elements(coalesce(i.componentes,'[]')) c where c->>'codigo'=k))))))) then
    raise exception 'La reserva de la entrega debe corresponder a los artículos del retiro.' using errcode='42501';
   end if;$a$,
 $b$   if exists(select 1 from business_internal.changed_records('entregas') e where e.before_value is null and e.after_value->>'pedido_numero'=r.record_id and e.after_value->'metadata' ? 'reservado') then
    raise exception 'El stock ahora se descuenta al cobrar. Recargá la página para actualizar el sistema y volvé a cobrar.' using errcode='22023';
   end if;$b$,
 -- El control final de saldo mira los tickets anteriores al que se cobra; en el resto de las operaciones, todos.
 $a$-delta>greatest(0,business_internal.free_stock_before(x.code,x.branch)) then$a$,
 $b$-delta>greatest(0,business_internal.free_stock_before(x.code,x.branch,case when operation='sale.collect' then (select min(c.record_id::bigint) from business_internal.changed_records('ventas') c where c.before_value->>'estado'='esperando_cobro') end)) then$b$]);

revoke all on all functions in schema business_internal from public,anon,authenticated;
