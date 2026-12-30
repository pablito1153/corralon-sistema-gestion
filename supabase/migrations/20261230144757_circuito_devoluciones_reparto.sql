-- 30/12/2026 · Cierre del circuito cuando una venta se cancela, se devuelve o no se pudo entregar.
--  · Devolver baja lo que faltaba entregar y, si la venta tenía saldo, primero descuenta esa deuda (metadata.descuentaSaldo).
--  · Cancelar un pedido por encargo devuelve al stock lo que se le había asignado, anula su entrega y reintegra cada pago como corresponde.
--  · Una venta que salió sin cobrar y no se entregó se puede cancelar.
--  · Los pedidos por encargo entregados admiten devolución (metadata.pedidoVentaNumero en la nota de crédito).
create or replace function pg_temp.patch_function(signature text,replacements text[]) returns void language plpgsql as $$
declare d text=pg_get_functiondef(signature::regprocedure);i int;
begin
 for i in 1..array_length(replacements,1) by 2 loop
  if position(replacements[i] in d)=0 then raise exception 'Patrón no encontrado en %: %',signature,replacements[i];end if;
  if (length(d)-length(replace(d,replacements[i],'')))<>length(replacements[i]) then raise exception 'Patrón ambiguo en %: %',signature,replacements[i];end if;
  d=replace(d,replacements[i],replacements[i+1]);
 end loop;
 execute d;
end $$;
-- Reemplaza todo lo que hay desde «desde» hasta justo antes de «hasta».
create or replace function pg_temp.patch_block(signature text,desde text,hasta text,nuevo text) returns void language plpgsql as $$
declare d text=pg_get_functiondef(signature::regprocedure);a int=position(desde in d);b int;
begin
 if a=0 then raise exception 'Bloque no encontrado en %: %',signature,desde;end if;
 b=position(hasta in substr(d,a+length(desde)));
 if b=0 then raise exception 'Fin de bloque no encontrado en %: %',signature,hasta;end if;
 execute left(d,a-1)||nuevo||substr(d,a+length(desde)+b-1);
end $$;

-- 1) Lectura común de los renglones de una venta de mostrador o de un pedido por encargo.
create or replace function business_internal.document_lines(channel text,doc bigint)
 returns table(orden integer,codigo text,cantidad numeric,precio numeric,es_combo boolean,componentes jsonb) language sql stable security definer set search_path to '' as $$
 select i.orden,i.codigo,i.cantidad,i.precio,coalesce(i.es_combo,false),coalesce(i.componentes,'[]'::jsonb) from public.venta_items i where channel='pos' and i.venta_numero=doc
 union all
 select i.orden,i.codigo,i.cantidad,i.precio,coalesce((i.metadata->>'esCombo')::boolean,false),coalesce(i.metadata->'componentes','[]'::jsonb) from public.pedido_venta_items i where channel='pedidos' and i.pedido_numero=doc
$$;
create or replace function business_internal.credit_note_channel(note jsonb) returns text language sql immutable set search_path to '' as $$
 select case when note->'metadata'->>'pedidoVentaNumero' is not null then 'pedidos' else 'pos' end $$;
create or replace function business_internal.credit_note_document(note jsonb) returns bigint language sql immutable set search_path to '' as $$
 select coalesce(note->'metadata'->>'pedidoVentaNumero',note->>'pedido_numero')::bigint $$;
-- Parte de una nota de crédito que solo achica lo que el cliente todavía debía: no mueve plata.
create or replace function business_internal.credit_note_refund(note jsonb) returns numeric language sql immutable set search_path to '' as $$
 select (note->>'total')::numeric-coalesce((note->'metadata'->>'descuentaSaldo')::numeric,0) $$;
create or replace function business_internal.returned_materials(channel text,doc bigint,note text default null)
 returns table(codigo text,cantidad numeric) language sql stable security definer set search_path to '' as $$
 select parts.code,sum(i.cantidad*parts.qty) from public.notas_credito n
  join public.nota_credito_items i on i.notas_credit_id=n.id
  join business_internal.document_lines(channel,doc) l on l.orden=(i.metadata->>'idx')::integer
  cross join lateral(select l.codigo code,1::numeric qty where not l.es_combo
   union all select c->>'codigo',(c->>'cantidad')::numeric from jsonb_array_elements(l.componentes) c where l.es_combo) parts
 where business_internal.credit_note_channel(to_jsonb(n))=channel and business_internal.credit_note_document(to_jsonb(n))=doc and (note is null or n.id=note)
 group by parts.code
$$;
-- Cantidades de una entrega por artículo: lo que falta entregar o lo que ya se dio de baja por una devolución.
create or replace function business_internal.delivery_materials(delivery jsonb,kind text)
 returns table(codigo text,cantidad numeric) language sql stable security definer set search_path to '' as $$
 select parts.code,sum(q.cant*parts.qty) from public.entrega_items i
  cross join lateral(select coalesce((delivery->'metadata'->'devuelto'->>i.orden)::numeric,0) dev,coalesce((delivery->'metadata'->'retirado'->>i.orden)::numeric,0) ret) x
  cross join lateral(select case when kind='devuelto' then x.dev when delivery->>'estado' in('entregado','cancelado') then 0 else greatest(0,i.cantidad-x.ret-x.dev) end cant) q
  cross join lateral(select i.codigo code,1::numeric qty where not coalesce((i.metadata->>'esCombo')::boolean,false)
   union all select c->>'codigo',(c->>'cantidad')::numeric from jsonb_array_elements(coalesce(i.metadata->'componentes','[]'::jsonb)) c where coalesce((i.metadata->>'esCombo')::boolean,false)) parts
 where i.entrega_id=delivery->>'id' group by parts.code
$$;
-- La entrega sigue en el depósito y completa: todavía no salió ni se llevó nada.
create or replace function business_internal.delivery_untouched(delivery jsonb) returns boolean language sql immutable set search_path to '' as $$
 select delivery->>'estado' in('pendiente','en_preparacion','listo_despacho')
  and not exists(select 1 from jsonb_array_elements_text(coalesce(delivery->'metadata'->'retirado','[]'::jsonb)) q where q::numeric>0) $$;

-- 2) Notas de crédito: ventas de mostrador y pedidos por encargo.
create or replace function business_internal.validate_credit_notes() returns void language plpgsql security definer set search_path to '' as $$
declare r record;s jsonb;line jsonb;original record;channel text;doc bigint;factor numeric;expected_total numeric;returned numeric;paid numeric;prior numeric;debt numeric;refund numeric;medium text;toba numeric;
begin
 for r in select * from business_internal.changed_records('notas_credito') loop
  if r.before_value is not null then continue;end if;
  channel=business_internal.credit_note_channel(r.after_value);doc=business_internal.credit_note_document(r.after_value);medium=r.after_value->'metadata'->>'medioReintegro';
  if channel='pos' then
   select to_jsonb(v) into s from public.ventas v where numero=doc;
   if s->>'estado' not in('pagado','pendiente_pago') then s=null;end if;
   select coalesce(sum(p.monto),0),coalesce(sum(p.monto) filter(where p.medio='TOBA'),0) into paid,toba from public.venta_pagos p where p.venta_numero=doc;
  else
   if r.after_value->>'pedido_numero' is not null then raise exception 'La devolución corresponde a una sola venta.' using errcode='22023';end if;
   select to_jsonb(v) into s from public.pedidos_venta v where numero=doc;
   if s->>'etapa'<>'entregado' and not(s->>'etapa'='recibido' and exists(select 1 from public.entregas e where e.pedido_venta_numero=doc and exists(select 1 from jsonb_array_elements_text(coalesce(e.metadata->'retirado','[]')) q where q::numeric>0))) then
    raise exception 'El pedido todavía no se entregó: se cancela, no se devuelve.' using errcode='22023';end if;
   select coalesce(sum(p.monto),0),coalesce(sum(p.monto) filter(where p.medio='TOBA'),0) into paid,toba from public.pedido_venta_pagos p where p.pedido_numero=doc;
  end if;
  if s is null or s->>'cliente_id' is distinct from r.after_value->>'cliente_id' or s->>'sucursal' is distinct from r.after_value->>'sucursal' then raise exception 'La devolución no corresponde a una venta cobrada.' using errcode='22023';end if;
  factor=case when (s->>'subtotal')::numeric>0 then ((s->>'subtotal')::numeric-coalesce((s->>'descuento')::numeric,0))/(s->>'subtotal')::numeric else 1 end;
  expected_total=0;
  for line in select to_jsonb(i) from public.nota_credito_items i where notas_credit_id=r.record_id loop
   original=null;select * into original from business_internal.document_lines(channel,doc) l where l.orden=(line->'metadata'->>'idx')::integer;
   if original.orden is null or original.codigo is distinct from line->>'codigo' or (line->>'cantidad')::numeric<=0 then raise exception 'Artículo de devolución inválido.' using errcode='22023';end if;
   select coalesce(sum(i.cantidad),0) into returned from public.nota_credito_items i join public.notas_credito h on h.id=i.notas_credit_id
    where business_internal.credit_note_channel(to_jsonb(h))=channel and business_internal.credit_note_document(to_jsonb(h))=doc and coalesce((i.metadata->>'idx')::integer,-1)=original.orden;
   if returned>original.cantidad then raise exception 'No se puede devolver más de lo vendido.' using errcode='22023';end if;
   if (line->>'precio')::numeric<>round(original.precio*factor) or coalesce((line->'metadata'->>'importe')::numeric,0)<>round(original.precio*factor*(line->>'cantidad')::numeric) then raise exception 'El reintegro debe usar el importe histórico cobrado.' using errcode='42501';end if;
   expected_total=expected_total+round(original.precio*factor*(line->>'cantidad')::numeric);
  end loop;
  if expected_total<=0 or expected_total<>(r.after_value->>'total')::numeric then raise exception 'Total de nota de crédito inválido.' using errcode='22023';end if;
  -- Si el cliente todavía debía parte de esa venta, la devolución achica primero esa deuda y solo se reintegra el resto.
  select coalesce(sum((h.metadata->>'descuentaSaldo')::numeric),0) into prior from public.notas_credito h where h.id<>r.record_id and business_internal.credit_note_channel(to_jsonb(h))=channel and business_internal.credit_note_document(to_jsonb(h))=doc;
  debt=case when channel='pedidos' or s->>'estado'='pendiente_pago' or business_internal.operation_before('ventas',doc::text)->>'estado'='pendiente_pago' then greatest(0,round((s->>'total')::numeric-paid-prior,2)) else 0 end;
  if coalesce((r.after_value->'metadata'->>'descuentaSaldo')::numeric,0)<>least(expected_total,debt) then raise exception 'La devolución descuenta primero lo que el cliente todavía debía de esa venta. Recargá la página y volvé a intentar.' using errcode='22023';end if;
  refund=business_internal.credit_note_refund(r.after_value);
  if (refund=0)<>(medium is not distinct from 'Saldo pendiente') then raise exception 'La forma de reintegro no coincide con lo que hay que devolver.' using errcode='22023';end if;
  if medium='Aplicado a cambio' and (channel='pedidos' or debt>0) then raise exception 'Un cambio exige una venta de mostrador cobrada por completo.' using errcode='22023';end if;
  if medium='TOBA' and refund>toba-(select coalesce(sum(business_internal.credit_note_refund(to_jsonb(h))),0) from public.notas_credito h where h.id<>r.record_id and business_internal.credit_note_channel(to_jsonb(h))=channel and business_internal.credit_note_document(to_jsonb(h))=doc and h.metadata->>'medioReintegro'='TOBA')+0.01 then
   raise exception 'La anulación en el POSNET TOBA no puede superar lo que cobró TOBA en esa venta.' using errcode='22023';
  end if;
  if channel='pos' and coalesce((s->'metadata'->>'saldoDevuelto')::numeric,0)<>prior+least(expected_total,debt) or channel='pedidos' and coalesce((s->'metadata'->>'saldoDevuelto')::numeric,0)<>prior+least(expected_total,debt) then
   raise exception 'La venta debe reflejar lo que la devolución descontó de su saldo.' using errcode='22023';end if;
 end loop;
end $$;

-- 3) Stock que vuelve por una devolución o por cancelar una venta o un pedido que no se entregó.
create or replace function business_internal.return_stock_expected() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare expected jsonb='[]';n record;x record;s jsonb;channel text;doc bigint;branch text;q numeric;held numeric;old_balance numeric;gone numeric;missing numeric;missing_after numeric;
begin
 for n in select * from business_internal.changed_records('notas_credito') where before_value is null loop
  channel=business_internal.credit_note_channel(n.after_value);doc=business_internal.credit_note_document(n.after_value);
  if channel='pos' then select to_jsonb(h) into s from public.ventas h where numero=doc;branch=s->>'sucursal';
  else select to_jsonb(h) into s from public.pedidos_venta h where numero=doc;branch=s->>'sucursal_entrega';end if;
  for x in select * from business_internal.returned_materials(channel,doc,n.record_id) loop
   q=x.cantidad;
   select coalesce(sum(greatest(0,(z.before_value->>'comprado')::numeric-(z.after_value->>'comprado')::numeric)),0) into held from business_internal.changed_records('acopio_materiales') z where z.after_value->>'codigo'=x.codigo and z.after_value->>'acopio_id'=s->'metadata'->>'acopioId';
   select coalesce(sum(greatest(0,(business_internal.operation_before('acopio_materiales',m.id)->>'comprado')::numeric-(business_internal.operation_before('acopio_materiales',m.id)->>'retirado')::numeric)),0) into old_balance from public.acopio_materiales m where m.acopio_id=s->'metadata'->>'acopioId' and m.codigo=x.codigo;
   if held<>least(q,old_balance) then raise exception 'La devolución debe liberar exactamente la parte aún reservada del acopio.' using errcode='42501';end if;
   q=q-held;
   -- Lo que nunca salió del stock (vendido sin mercadería) tampoco vuelve.
   select coalesce(sum((select m.cantidad from business_internal.delivery_materials(e.after_value,'devuelto') m where m.codigo=x.codigo)),0)-coalesce(sum((select m.cantidad from business_internal.delivery_materials(e.before_value,'devuelto') m where m.codigo=x.codigo)),0),
     coalesce(sum((e.before_value->'metadata'->'faltantes'->>x.codigo)::numeric),0),coalesce(sum((e.after_value->'metadata'->'faltantes'->>x.codigo)::numeric),0) into gone,missing,missing_after
    from business_internal.changed_records('entregas') e where case when channel='pos' then e.after_value->>'pedido_numero' else e.after_value->>'pedido_venta_numero' end=doc::text;
   if gone>x.cantidad then raise exception 'No se da de baja de la entrega más de lo devuelto.' using errcode='42501';end if;
   if round(missing-missing_after,2)<>round(least(gone,missing),2) then raise exception 'La devolución debe descontar primero la mercadería que faltaba entregar.' using errcode='42501';end if;
   q=round(q-(missing-missing_after),2);
   if exists(select 1 from public.productos p where p.codigo=x.codigo and p.por_encargo) and exists(select 1 from public.ordenes_compra oc join public.orden_compra_items i on i.orden_compra_id=oc.id where oc.id in(select jsonb_array_elements_text(coalesce(s->'encargo'->'ocIds','[]'))) and i.cantidad_recibida<i.cantidad) then q=0;end if;
   if q>0 then expected=expected||jsonb_build_array(jsonb_build_object('codigo',x.codigo,'sucursal',branch,'direccion','in','cantidad',q));end if;
  end loop;
 end loop;
 return expected;
end $$;
create or replace function business_internal.cancel_stock_expected(operation text) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare expected jsonb='[]';r record;x record;q numeric;branch text;
begin
 if operation='sale.cancel' then
  for r in select * from business_internal.changed_records('ventas') where before_value->>'estado'='pendiente_pago' loop
   branch=r.after_value->>'sucursal';
   for x in select * from business_internal.sale_materials(r.record_id::bigint) loop
    if exists(select 1 from public.productos p where p.codigo=x.codigo and p.por_encargo) and not exists(select 1 from public.venta_items i where i.venta_numero=r.record_id::bigint and i.codigo=x.codigo and coalesce((i.metadata->>'ventaStock')::boolean,false)) then
     select coalesce(sum(m.cantidad),0) into q from public.movimientos_stock m where m.codigo=x.codigo and m.sucursal=branch and m.tipo='egreso' and m.observacion='Venta pedido #'||r.record_id||' (stock remanente por encargo)';
     select q+coalesce(sum(i.cantidad_recibida),0) into q from public.orden_compra_items i join public.ordenes_compra oc on oc.id=i.orden_compra_id where i.codigo=x.codigo and oc.id in(select jsonb_array_elements_text(coalesce(r.before_value->'encargo'->'ocIds','[]')));
     q=least(x.cantidad,q);
    else
     select x.cantidad-coalesce(sum((business_internal.operation_before('entregas',e.id)->'metadata'->'faltantes'->>x.codigo)::numeric),0) into q from public.entregas e where e.pedido_numero=r.record_id::bigint;
    end if;
    if q>0 then expected=expected||jsonb_build_array(jsonb_build_object('codigo',x.codigo,'sucursal',branch,'direccion','in','cantidad',q));end if;
   end loop;
  end loop;
 else
  for r in select * from business_internal.changed_records('pedidos_venta') where before_value->>'etapa' in('solicitado','recibido') and after_value->>'etapa'='cancelado' loop
   if r.before_value->'entrega'->>'tipo'='acopio' then continue;end if;
   branch=r.after_value->>'sucursal_entrega';
   for x in select * from business_internal.order_materials(r.record_id::bigint) loop
    select coalesce(sum(m.cantidad),0) into q from public.movimientos_stock m where m.codigo=x.codigo and m.sucursal=branch and m.tipo='egreso' and m.observacion='Pedido PV-'||r.record_id||' (stock remanente por encargo)';
    select q+coalesce(sum(i.cantidad_recibida),0) into q from public.orden_compra_items i join public.ordenes_compra oc on oc.id=i.orden_compra_id where i.codigo=x.codigo and oc.id in(select jsonb_array_elements_text(coalesce(r.before_value->'encargo'->'ocIds','[]')));
    q=least(x.cantidad,q);
    if q>0 then expected=expected||jsonb_build_array(jsonb_build_object('codigo',x.codigo,'sucursal',branch,'direccion','in','cantidad',q));end if;
   end loop;
  end loop;
 end if;
 return expected;
end $$;

-- 4) Pagos de un pedido cancelado que vuelven a la cuenta corriente en lugar de salir de la caja.
create or replace function business_internal.order_cancel_credit(order_number bigint) returns numeric language sql stable security definer set search_path to '' as $$
 select coalesce(sum(p.monto),0) from public.pedido_venta_pagos p where p.pedido_numero=order_number and
  (p.medio in('Cuenta corriente','Saldo a favor') or p.acreditacion='rechazada' or exists(select 1 from public.cheques c where c.id=p.metadata->>'chequeId' and c.estado='rechazado')) $$;

-- 5) Entregas: no puede quedar por entregar más de lo vendido menos lo devuelto.
create or replace function business_internal.validate_delivery_operations(operation text) returns void language plpgsql security definer set search_path to '' as $$
declare r record;d record;x record;s jsonb;
begin
 if operation not in('sale.return','sale.cancel','order.cancel','delivery.edit','delivery.stock') then return;end if;
 for r in select * from business_internal.changed_records('entregas') where after_value->>'estado' is distinct from before_value->>'estado' or after_value->'metadata'->'devuelto' is distinct from before_value->'metadata'->'devuelto' loop
  if operation='sale.return' then
   if not business_internal.delivery_untouched(r.before_value) and r.before_value->>'estado'='en_reparto' then raise exception 'La mercadería está en el camión: registrá primero qué pasó con la entrega.' using errcode='22023';end if;
   if r.after_value->>'estado' is distinct from r.before_value->>'estado' and (r.after_value->>'estado' not in('entregado','cancelado')
     or exists(select 1 from business_internal.delivery_materials(r.after_value||'{"estado":"pendiente"}','pendiente') m where m.cantidad>0)) then raise exception 'La devolución solo cierra una entrega cuando no queda nada por entregar.' using errcode='42501';end if;
  elsif operation in('sale.cancel','order.cancel') then
   if r.after_value->>'estado'<>'cancelado' or not business_internal.delivery_untouched(r.before_value) then raise exception 'Solo se cancela una venta cuya mercadería sigue en el depósito.' using errcode='22023';end if;
  end if;
 end loop;
 for d in
  select distinct 'pos' channel,(e.after_value->>'pedido_numero')::bigint doc from business_internal.changed_records('entregas') e where e.after_value->>'pedido_numero' is not null and e.after_value->>'acopio_id' is null
  union select 'pedidos',(e.after_value->>'pedido_venta_numero')::bigint from business_internal.changed_records('entregas') e where e.after_value->>'pedido_venta_numero' is not null and e.after_value->>'acopio_id' is null
  union select business_internal.credit_note_channel(n.after_value),business_internal.credit_note_document(n.after_value) from business_internal.changed_records('notas_credito') n where n.before_value is null
  union select 'pos',v.record_id::bigint from business_internal.changed_records('ventas') v where v.after_value->>'estado'='cancelado'
  union select 'pedidos',v.record_id::bigint from business_internal.changed_records('pedidos_venta') v where v.after_value->>'etapa'='cancelado'
 loop
  if d.channel='pos' then select to_jsonb(v) into s from public.ventas v where numero=d.doc;else select to_jsonb(v) into s from public.pedidos_venta v where numero=d.doc;end if;
  if coalesce(s->>'estado',s->>'etapa')='cancelado' then
   if exists(select 1 from public.entregas e where case when d.channel='pos' then e.pedido_numero else e.pedido_venta_numero end=d.doc and e.estado<>'cancelado') then raise exception 'Al cancelar la venta también se cancela su entrega. Recargá la página y volvé a intentar.' using errcode='22023';end if;
   continue;
  end if;
  for x in
   with falta as(select m.codigo,sum(m.cantidad) q from public.entregas e cross join lateral business_internal.delivery_materials(to_jsonb(e),'pendiente') m
     where e.acopio_id is null and case when d.channel='pos' then e.pedido_numero else e.pedido_venta_numero end=d.doc group by m.codigo),
    vendido as(select m.code codigo,m.cantidad q from (select a.codigo code,a.cantidad from business_internal.sale_materials(d.doc) a where d.channel='pos' union all select b.codigo,b.cantidad from business_internal.order_materials(d.doc) b where d.channel='pedidos') m),
    devuelto as(select m.codigo,m.cantidad q from business_internal.returned_materials(d.channel,d.doc) m)
   select f.codigo from falta f left join vendido v using(codigo) left join devuelto n using(codigo) where round(f.q,2)>round(coalesce(v.q,0)-coalesce(n.q,0),2) loop
   raise exception 'Queda por entregar más de lo que el cliente compró y no devolvió (%). Recargá la página y volvé a intentar.',coalesce((select nombre from public.productos where productos.codigo=x.codigo),x.codigo) using errcode='22023';
  end loop;
 end loop;
end $$;

-- 6) Una hoja de reparto cerrada no se reescribe.
create or replace function business_internal.guard_closed_sheet() returns trigger language plpgsql security definer set search_path to '' as $$
begin
 if auth.uid() is not null and old.metadata ? 'cierre' and (new.metadata is distinct from old.metadata or new.fecha is distinct from old.fecha or new.chofer_id is distinct from old.chofer_id or new.vehiculo_id is distinct from old.vehiculo_id) then
  raise exception 'La hoja de reparto ya está cerrada.' using errcode='42501';end if;
 return new;
end $$;
create trigger guard_closed_sheet before update on public.hojas_reparto for each row execute function business_internal.guard_closed_sheet();

-- 7) Enganches en las validaciones existentes.
select pg_temp.patch_function('business_internal.operation_table_allowed(text,text)',array[
 $a$"sale.cancel":["ventas"]$a$,$b$"sale.cancel":["ventas","entregas","stock_sucursal","movimientos_stock"]$b$,
 $a$"sale.return":["ventas",$a$,$b$"sale.return":["entregas","pedidos_venta","ventas",$b$,
 $a$"order.cancel":["pedidos_venta",$a$,$b$"order.cancel":["entregas","stock_sucursal","movimientos_stock","cuenta_corriente_movimientos","cheques","pedidos_venta",$b$]);
select pg_temp.patch_function('business_internal.validate_business_operation(text,jsonb,jsonb)',array[
 $a$ perform business_internal.validate_cash_operation($a$,$b$ perform business_internal.validate_delivery_operations(operation);
 perform business_internal.validate_cash_operation($b$]);

select pg_temp.patch_block('business_internal.validate_sale_operations(text)',
 $a$ for r in select * from business_internal.changed_records('notas_credito') loop$a$,$a$end $function$$a$,
 $b$ perform business_internal.validate_credit_notes();
$b$);
select pg_temp.patch_function('business_internal.validate_sale_operations(text)',array[
 $a$   if o is null or o->>'estado'<>'esperando_cobro' or s->>'estado'<>'cancelado' or$a$,
 $b$   if o->>'estado'='pendiente_pago' and (not public.business_can('cajaPos') or business_internal.is_read_only_owner()) then raise exception 'Cancelar una venta ya despachada corresponde a Caja.' using errcode='42501';end if;
   if o is null or o->>'estado' not in('esperando_cobro','pendiente_pago') or s->>'estado'<>'cancelado' or$b$,
 $a$  elsif s->>'estado' is distinct from o->>'estado' and o is not null and operation not in('sale.collect') then$a$,
 $b$  elsif operation='sale.return' and o->>'estado'='pendiente_pago' then
   select coalesce(sum(monto),0) into paid from public.venta_pagos where venta_numero=r.record_id::bigint;
   if s->>'estado' is distinct from (case when round(paid,2)<round((s->>'total')::numeric-coalesce((s->'metadata'->>'saldoDevuelto')::numeric,0),2) then 'pendiente_pago' else 'pagado' end) then raise exception 'El estado de la venta no coincide con lo que queda por cobrar.' using errcode='22023';end if;
  elsif s->>'estado' is distinct from o->>'estado' and o is not null and operation not in('sale.collect') then$b$,
 $a$   if paid>(s->>'total')::numeric+0.01 then raise exception 'Los pagos superan el total de la venta.'$a$,
 $b$   if paid>(s->>'total')::numeric-coalesce((s->'metadata'->>'saldoDevuelto')::numeric,0)+0.01 then raise exception 'Los pagos superan el total de la venta.'$b$,
 $a$when round(paid,2)<round((s->>'total')::numeric,2) then 'pendiente_pago'$a$,
 $b$when round(paid,2)<round((s->>'total')::numeric-coalesce((s->'metadata'->>'saldoDevuelto')::numeric,0),2) then 'pendiente_pago'$b$,
 $a$    (operation='delivery.edit' and o->>'etapa'='entregado' and s->>'etapa'='recibido') or$a$,
 $b$    (operation='delivery.edit' and o->>'etapa'='entregado' and s->>'etapa'='recibido') or
    (operation='sale.return' and o->>'etapa'='recibido' and s->>'etapa'='entregado') or$b$,
 $a$  if paid>(s->>'total')::numeric+0.01 then raise exception 'Los pagos superan el total del pedido.'$a$,
 $b$  if operation<>'order.cancel' and paid>(s->>'total')::numeric-coalesce((s->'metadata'->>'saldoDevuelto')::numeric,0)+0.01 and operation<>'sale.return' then raise exception 'Los pagos superan el total del pedido.'$b$,
 $a$   select linked+coalesce(sum(monto),0) into linked from public.pedido_venta_pagos where pedido_numero=r.record_id::bigint and medio='TOBA';$a$,
 $b$   if exists(select 1 from public.pedido_venta_pagos p where p.pedido_numero=r.record_id::bigint and p.acreditacion='pendiente') then raise exception 'El pedido tiene una transferencia sin verificar: confirmala o rechazala antes de cancelar.' using errcode='22023';end if;
   if exists(select 1 from public.pedido_venta_pagos p join public.cheques c on c.id=p.metadata->>'chequeId' where p.pedido_numero=r.record_id::bigint and c.estado in('depositado','en_cartera')) then raise exception 'El cheque del pedido se devuelve al cliente al cancelar; si está depositado, esperá a que se acredite o se rechace.' using errcode='22023';end if;
   select linked+coalesce(sum(monto),0) into linked from public.pedido_venta_pagos where pedido_numero=r.record_id::bigint and medio='TOBA';
   linked=linked+business_internal.order_cancel_credit(r.record_id::bigint);$b$]);
select pg_temp.patch_function('business_internal.validate_sale_operations(text)',array[
 $a$ perform business_internal.validate_credit_notes();$a$,
 $b$ if operation='order.cancel' then
  for r in select * from business_internal.changed_records('cheques') loop
   if r.before_value->>'estado' is distinct from 'en_cartera' or r.after_value->>'estado' is distinct from 'anulado'
    or (business_internal.record_value(r.after_value)-array['estado','historial','metadata']) is distinct from (business_internal.record_value(r.before_value)-array['estado','historial','metadata'])
    or not exists(select 1 from public.pedido_venta_pagos p join business_internal.changed_records('pedidos_venta') v on v.record_id=p.pedido_numero::text where p.metadata->>'chequeId'=r.record_id) then raise exception 'Cancelar un pedido solo devuelve los cheques que estaban en cartera por ese pedido.' using errcode='42501';end if;
  end loop;
 end if;
 perform business_internal.validate_credit_notes();$b$]);

select pg_temp.patch_block('business_internal.validate_stock_operation(text)',
 $a$ elsif operation='sale.return' then$a$,$a$ elsif operation='order.acopio' then$a$,
 $b$ elsif operation='sale.return' then
  expected=business_internal.return_stock_expected();
 elsif operation in('sale.cancel','order.cancel') then
  expected=business_internal.cancel_stock_expected(operation);
$b$);
-- Lo que llega para una compra cancelada o ya devuelta queda libre en el stock.
select pg_temp.patch_function('business_internal.validate_stock_operation(text)',array[
 $a$    if assigned then expected=expected||jsonb_build_array(jsonb_build_object('codigo',v->>'codigo','sucursal',branch,'direccion','out','cantidad',q));end if;$a$,
 $b$    if assigned and s->'metadata'->>'pedidoCanal'='pedidos' then
     select p.etapa<>'cancelado' and not(exists(select 1 from public.entregas e where e.pedido_venta_numero=p.numero) and not exists(select 1 from public.entregas e where e.pedido_venta_numero=p.numero and e.estado<>'cancelado')) into assigned from public.pedidos_venta p where numero=(s->>'pedido_numero')::bigint;
    elsif assigned then
     select p.estado<>'cancelado' and not(exists(select 1 from public.entregas e where e.pedido_numero=p.numero) and not exists(select 1 from public.entregas e where e.pedido_numero=p.numero and e.estado<>'cancelado')) into assigned from public.ventas p where numero=(s->>'pedido_numero')::bigint;
    end if;
    if assigned then expected=expected||jsonb_build_array(jsonb_build_object('codigo',v->>'codigo','sucursal',branch,'direccion','out','cantidad',q));end if;$b$]);

select pg_temp.patch_function('business_internal.validate_payment_links(text)',array[
 $a$if p is null or amount>(p->>'total')::numeric or$a$,$b$if p is null or amount>business_internal.credit_note_refund(p) or$b$,
 $a$  select expected_value-coalesce(sum((n.after_value->>'total')::numeric),0) into expected_value$a$,
 $b$  if operation='order.cancel' then select expected_value-coalesce(sum(business_internal.order_cancel_credit(v.record_id::bigint)),0) into expected_value from business_internal.changed_records('pedidos_venta') v where v.after_value->>'cliente_id'=cc.id and v.after_value->>'etapa'='cancelado' and v.before_value->>'etapa'<>'cancelado';end if;
  select expected_value-coalesce(sum(business_internal.credit_note_refund(n.after_value)),0) into expected_value$b$,
 $a$ -- Check the reverse direction too: no charge-to-account without its debit.$a$,
 $b$ -- Cancelar un pedido cobrado a cuenta corriente siempre le descuenta esa deuda al cliente.
 if operation='order.cancel' then
  for r in select * from business_internal.changed_records('pedidos_venta') v where v.after_value->>'etapa'='cancelado' and business_internal.order_cancel_credit(v.record_id::bigint)>0 loop
   if not exists(select 1 from business_internal.changed_records('cuenta_corriente_movimientos') x where x.before_value is null and x.after_value->>'cliente_id'=r.after_value->>'cliente_id') then raise exception 'Falta descontar de la cuenta corriente lo que el cliente debía por este pedido. Recargá la página y volvé a intentar.' using errcode='22023';end if;
  end loop;
 end if;
 -- Check the reverse direction too: no charge-to-account without its debit.$b$]);
select pg_temp.patch_function('business_internal.validate_cash_operation(text,jsonb)',array[
 $a$from public.notas_credito n where id=id_value;expected_value=(source_value->>'total')::numeric;$a$,$b$from public.notas_credito n where id=id_value;expected_value=business_internal.credit_note_refund(source_value);$b$,
 $a$   if v->>'tipo'<>'egreso' or source_value->>'sucursal' is distinct from session_value->>'sucursal' then$a$,
 $b$   if v->>'tipo'<>'egreso' or source_value->>'sucursal' is distinct from session_value->>'sucursal' or business_internal.credit_note_channel(source_value) is distinct from session_value->>'canal' then$b$]);
select pg_temp.patch_function('business_internal.cash_session_snapshot(jsonb)',array[
 $a$(source_row->>'total')::numeric$a$,$b$(source_row->>'total')::numeric-coalesce((source_row->'metadata'->>'descuentaSaldo')::numeric,0)$b$]);

select pg_temp.patch_function('business_internal.guard_critical_record(text,text,jsonb,jsonb)',array[
 $a$  if (coalesce(v->'metadata','{}')-array['devoluciones','cobroDomicilio','fechaDespacho']) is distinct from (coalesce(o->'metadata','{}')-array['devoluciones','cobroDomicilio','fechaDespacho']) then$a$,
 $b$  if (coalesce(v->'metadata','{}')-array['devoluciones','cobroDomicilio','fechaDespacho']-case when op='sale.return' then array['saldoDevuelto'] when op='sale.cancel' then array['motivoCancelacion','canceladoPor','fechaCancelacion'] else '{}'::text[] end) is distinct from
     (coalesce(o->'metadata','{}')-array['devoluciones','cobroDomicilio','fechaDespacho']-case when op='sale.return' then array['saldoDevuelto'] when op='sale.cancel' then array['motivoCancelacion','canceladoPor','fechaCancelacion'] else '{}'::text[] end) then$b$,
 $a$and not(op='sale.collect' and old_row->>'estado'='pendiente_pago' and new_row->>'estado'='pagado') then$a$,
 $b$and not(op in('sale.collect','sale.return') and old_row->>'estado'='pendiente_pago' and new_row->>'estado'='pagado') and not(op='sale.cancel' and old_row->>'estado'='pendiente_pago' and new_row->>'estado'='cancelado') then$b$,
 $a$  if op not in('sale.collect','sale.return',$a$,$b$  if op not in('sale.collect','sale.cancel','sale.return',$b$,
 $a$  if (coalesce(new_row->'metadata','{}')-array['historial',$a$,$b$  if op is distinct from 'sale.return' and new_row->'metadata'->'saldoDevuelto' is distinct from old_row->'metadata'->'saldoDevuelto' then raise exception 'El saldo de un pedido solo baja por una devolución.' using errcode='42501';end if;
  if (coalesce(new_row->'metadata','{}')-array['saldoDevuelto','historial',$b$,
 $a$     (coalesce(old_row->'metadata','{}')-array['historial',$a$,$b$     (coalesce(old_row->'metadata','{}')-array['saldoDevuelto','historial',$b$]);

select pg_temp.patch_function('business_internal.guard_workflow_record(text,jsonb,jsonb)',array[
 $a$where pedido_numero=(new_row->>'pedido_venta_numero')::bigint;
   balance=greatest(0,(source_value->>'total')::numeric-paid);$a$,
 $b$where pedido_numero=(new_row->>'pedido_venta_numero')::bigint;
   balance=greatest(0,(source_value->>'total')::numeric-paid-coalesce((source_value->'metadata'->>'saldoDevuelto')::numeric,0));$b$,
 $a$where venta_numero=(new_row->>'pedido_numero')::bigint;
   balance=greatest(0,(source_value->>'total')::numeric-paid);$a$,
 $b$where venta_numero=(new_row->>'pedido_numero')::bigint;
   balance=greatest(0,(source_value->>'total')::numeric-paid-coalesce((source_value->'metadata'->>'saldoDevuelto')::numeric,0));$b$,
 -- Con una parte que se retira y otra en el camión, solo cobra el que va a domicilio.
 $a$case when coalesce((source_value->'entrega'->>'contrarrembolso')::boolean,false) then balance else 0 end$a$,
 $b$case when coalesce((source_value->'entrega'->>'contrarrembolso')::boolean,false) and new_row->>'estado'<>'cancelado' and not(coalesce(source_value->>'modalidad','')='reparto' and coalesce(new_row->'metadata'->>'tipo','')='inmediata') then balance else 0 end$b$]);

select pg_temp.patch_function('business_internal.guard_delivery_shortage()',array[
 $a$ if tg_op='UPDATE' and (new.metadata->'faltantes'$a$,
 $b$ if tg_op='UPDATE' and new.metadata->'devuelto' is distinct from old.metadata->'devuelto' and business_internal.current_operation()<>'sale.return' then
  raise exception 'Lo que falta entregar solo baja con una devolución.' using errcode='42501';
 end if;
 if new.estado='cancelado' and (tg_op='INSERT' or old.estado is distinct from 'cancelado') and business_internal.current_operation() not in('sale.return','sale.cancel','order.cancel') then
  raise exception 'Una entrega se cancela al cancelar o devolver su venta.' using errcode='42501';
 end if;
 if tg_op='UPDATE' and old.estado='cancelado' and new.estado is distinct from 'cancelado' then
  raise exception 'Una entrega cancelada no se reabre.' using errcode='42501';
 end if;
 if tg_op='UPDATE' and business_internal.current_operation() in('sale.return','sale.cancel','order.cancel') and new.metadata->'reservado' is not distinct from old.metadata->'reservado' then return new;end if;
 if tg_op='UPDATE' and (new.metadata->'faltantes'$b$]);
select pg_temp.patch_function('business_internal.require_delivery_reversal_reason()',array[
 $a$ reverting boolean=new.estado is distinct from old.estado$a$,$b$ reverting boolean=new.estado is distinct from old.estado and new.estado is distinct from 'cancelado'$b$]);

-- 8) Correcciones posteriores sobre ventas con devolución.
select pg_temp.patch_function('public.correct_sale(jsonb,uuid)',array[
 $a$ credit=coalesce((s.metadata->'creditoNC'->>'monto')::numeric,0);$a$,$b$ credit=coalesce((s.metadata->'creditoNC'->>'monto')::numeric,0)+coalesce((s.metadata->>'saldoDevuelto')::numeric,0);$b$]);
select pg_temp.patch_function('public.correct_transfer(jsonb,uuid)',array[
 $a$  if pv.numero is null or pv.etapa not in('solicitado','recibido','entregado') then$a$,
 $b$  if voided and exists(select 1 from public.notas_credito x where x.metadata->>'pedidoVentaNumero'=pv.numero::text) then raise exception 'Ese pedido tiene una devolución: no se puede anular su cobro.' using errcode='22023';end if;
  if pv.numero is null or pv.etapa not in('solicitado','recibido','entregado') then$b$,
 $a$where e.pedido_numero=s.numero order by e.orden limit 1;$a$,$b$where e.pedido_numero=s.numero and e.estado<>'cancelado' order by (coalesce(e.metadata->>'tipo','')<>'inmediata') desc,e.orden limit 1;$b$]);

-- Al cancelar un pedido por encargo, el cheque que sigue en cartera se le devuelve al cliente.
select pg_temp.patch_function('business_internal.guard_cheque_transition()',array[
 $a$ or (old.estado='endosado'$a$,$b$ or (old.estado='en_cartera' and new.estado='anulado' and coalesce(current_setting('peuser.operation',true),'')='order.cancel')
 or (old.estado='endosado'$b$]);

revoke all on function business_internal.document_lines(text,bigint),business_internal.credit_note_channel(jsonb),business_internal.credit_note_document(jsonb),business_internal.credit_note_refund(jsonb),
 business_internal.returned_materials(text,bigint,text),business_internal.delivery_materials(jsonb,text),business_internal.delivery_untouched(jsonb),business_internal.validate_credit_notes(),business_internal.return_stock_expected(),
 business_internal.cancel_stock_expected(text),business_internal.order_cancel_credit(bigint),business_internal.validate_delivery_operations(text),business_internal.guard_closed_sheet() from public,anon,authenticated;
