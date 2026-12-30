create or replace function business_internal.sale_materials(sale_number bigint) returns table(codigo text,cantidad numeric)
language sql stable security definer set search_path='' as $$
 select code,sum(qty) from(
  select i.codigo code,i.cantidad qty from public.venta_items i where i.venta_numero=sale_number and not i.es_combo
  union all select c->>'codigo',i.cantidad*(c->>'cantidad')::numeric from public.venta_items i cross join lateral jsonb_array_elements(coalesce(i.componentes,'[]')) c where i.venta_numero=sale_number and i.es_combo
 ) x group by code
$$;
create or replace function business_internal.order_materials(order_number bigint) returns table(codigo text,cantidad numeric)
language sql stable security definer set search_path='' as $$
 select code,sum(qty) from(
  select i.codigo code,i.cantidad qty from public.pedido_venta_items i where i.pedido_numero=order_number and not coalesce((i.metadata->>'esCombo')::boolean,false)
  union all select c->>'codigo',i.cantidad*(c->>'cantidad')::numeric from public.pedido_venta_items i cross join lateral jsonb_array_elements(coalesce(i.metadata->'componentes','[]')) c where i.pedido_numero=order_number and coalesce((i.metadata->>'esCombo')::boolean,false)
 ) x group by code
$$;
create or replace function business_internal.free_stock_before(product_code text,branch text) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce((business_internal.operation_before('stock_sucursal',s.id)->>'cantidad')::numeric,0)-
  coalesce((select sum(greatest(0,(business_internal.operation_before('acopio_materiales',m.id)->>'comprado')::numeric-(business_internal.operation_before('acopio_materiales',m.id)->>'retirado')::numeric))
   from public.acopio_materiales m join public.acopios a on a.id=m.acopio_id
   where m.codigo=product_code and a.sucursal=branch and business_internal.operation_before('acopios',a.id) is not null),0)
 from (select coalesce((select id from public.stock_sucursal where producto_codigo=product_code and sucursal=branch),jsonb_build_array(product_code,branch)::text) id) s
$$;

create or replace function business_internal.validate_stock_operation(operation text) returns void
language plpgsql security definer set search_path='' as $$
declare expected jsonb='[]';actual jsonb='[]';r record;x record;s jsonb;v jsonb;o jsonb;q numeric;branch text;code text;direction text;assigned boolean;delta numeric;balance numeric;old_balance numeric;expected_balance numeric;materials jsonb;held numeric;
begin
 for r in select * from business_internal.changed_records('movimientos_stock') loop
  if r.before_value is not null then continue;end if;
  v=r.after_value;
  direction=case when v->>'tipo' in('egreso','rotura') or (v->>'tipo'='ajuste' and (v->>'cantidad')::numeric<0) then 'out' else 'in' end;
  actual=actual||jsonb_build_array(jsonb_build_object('codigo',v->>'codigo','sucursal',v->>'sucursal','direccion',direction,'cantidad',abs((v->>'cantidad')::numeric)));
 end loop;
 if operation='stock.adjust' then
  if not public.business_can('inventarioMov') then raise exception 'Ajustar stock requiere inventarioMov.' using errcode='42501';end if;
  for r in select * from business_internal.changed_records('movimientos_stock') where before_value is null loop
   if length(trim(coalesce(r.after_value->>'observacion','')))<3 or r.after_value->>'tipo' not in('ingreso','egreso','ajuste','rotura') then raise exception 'El ajuste exige un motivo y tipo válidos.' using errcode='22023';end if;
  end loop;
  expected=actual;
 elsif operation='stock.transfer' then
  if jsonb_array_length(actual)<>2 or (select count(distinct a->>'codigo') from jsonb_array_elements(actual) a)<>1 or (select count(distinct a->>'sucursal') from jsonb_array_elements(actual) a)<>2 or
   (select sum(case a->>'direccion' when 'in' then (a->>'cantidad')::numeric else -(a->>'cantidad')::numeric end) from jsonb_array_elements(actual) a)<>0 then raise exception 'La transferencia exige origen y destino por la misma cantidad.' using errcode='22023';end if;
  expected=actual;
 elsif operation='stock.exchange' then
  for r in select * from business_internal.changed_records('intercambios_stock') loop
   v=r.after_value;o=r.before_value;
   if o is null then if v->>'estado'<>'solicitado' then raise exception 'El intercambio se inicia como solicitado.';end if;continue;end if;
   if (business_internal.record_value(v)-array['estado','historial','metadata']) is distinct from (business_internal.record_value(o)-array['estado','historial','metadata']) then raise exception 'No se cambian el material ni las cantidades del intercambio.' using errcode='42501';end if;
   if o->>'estado'='solicitado' and v->>'estado'='en_transito' and public.business_can('intercambioGestionar') and public.business_branch_allowed(o->>'origen') then
    expected=expected||jsonb_build_array(jsonb_build_object('codigo',o->>'codigo','sucursal',o->>'origen','direccion','out','cantidad',(o->>'cantidad')::numeric));
   elsif o->>'estado'='en_transito' and v->>'estado'='recibido' and public.business_can('intercambioGestionar') and public.business_branch_allowed(o->>'destino') then
    expected=expected||jsonb_build_array(jsonb_build_object('codigo',o->>'codigo','sucursal',o->>'destino','direccion','in','cantidad',(o->>'cantidad')::numeric));
   elsif o->>'estado'='solicitado' and v->>'estado' in('rechazado','cancelado') then null;
   elsif v->>'estado' is distinct from o->>'estado' then raise exception 'Transición de intercambio no autorizada.' using errcode='42501';end if;
  end loop;
 elsif operation='sale.collect' then
  for r in select * from business_internal.changed_records('ventas') loop
   if r.before_value->>'estado'<>'esperando_cobro' or r.after_value->>'modalidad'='acopio' then continue;end if;
   for x in select * from business_internal.sale_materials(r.record_id::bigint) loop
    q=x.cantidad;branch=r.after_value->>'sucursal';
    if exists(select 1 from public.productos p where p.codigo=x.codigo and p.por_encargo) and
      not exists(select 1 from public.venta_items i where i.venta_numero=r.record_id::bigint and i.codigo=x.codigo and coalesce((i.metadata->>'ventaStock')::boolean,false)) then q=least(q,greatest(0,business_internal.free_stock_before(x.codigo,branch)));end if;
    if q>0 then expected=expected||jsonb_build_array(jsonb_build_object('codigo',x.codigo,'sucursal',branch,'direccion','out','cantidad',q));end if;
   end loop;
  end loop;
 elsif operation='acopio.retire' then
  for r in select * from business_internal.changed_records('acopio_materiales') loop
   if r.before_value is null then raise exception 'Retirar no permite crear una compra en acopio.' using errcode='42501';end if;
   q=(r.after_value->>'retirado')::numeric-(r.before_value->>'retirado')::numeric;
   if q<0 then raise exception 'No se pueden borrar retiros.';end if;
   select sucursal into branch from public.acopios where id=r.after_value->>'acopio_id';
   if q>0 then expected=expected||jsonb_build_array(jsonb_build_object('codigo',r.after_value->>'codigo','sucursal',branch,'direccion','out','cantidad',q));end if;
  end loop;
 elsif operation='purchase.receive' then
  for r in select * from business_internal.changed_records('orden_compra_items') loop
   o=r.before_value;v=r.after_value;
   if o is null or (business_internal.record_value(v)-'cantidad_recibida') is distinct from (business_internal.record_value(o)-'cantidad_recibida') then raise exception 'La recepción no modifica el pedido ni su costo.' using errcode='42501';end if;
   q=(v->>'cantidad_recibida')::numeric-(o->>'cantidad_recibida')::numeric;
   if q<0 then raise exception 'La recepción no revierte cantidades anteriores.';end if;
   select to_jsonb(oc) into s from public.ordenes_compra oc where id=v->>'orden_compra_id';
   branch=s->>'sucursal';
   if q>0 then
    expected=expected||jsonb_build_array(jsonb_build_object('codigo',v->>'codigo','sucursal',branch,'direccion','in','cantidad',q));
    assigned=false;
    if s->>'pedido_numero' is not null then
     if s->'metadata'->>'pedidoCanal'='pedidos' then select not coalesce((p.entrega->>'tipo')='acopio',false) and not (p.metadata?'acopioId') into assigned from public.pedidos_venta p where numero=(s->>'pedido_numero')::bigint;
     else select p.modalidad<>'acopio' and not (p.metadata?'acopioId') into assigned from public.ventas p where numero=(s->>'pedido_numero')::bigint;end if;
    end if;
    if assigned then expected=expected||jsonb_build_array(jsonb_build_object('codigo',v->>'codigo','sucursal',branch,'direccion','out','cantidad',q));end if;
   end if;
  end loop;
 elsif operation in('order.confirm','order.collect') then
  for r in select * from business_internal.changed_records('pedidos_venta') loop
   if r.after_value->>'etapa' not in('solicitado','recibido') or r.after_value->'entrega'->>'tipo'='acopio' or not exists(select 1 from public.pedido_venta_pagos where pedido_numero=r.record_id::bigint) or coalesce(jsonb_array_length(r.before_value->'encargo'->'ocIds'),0)>0 or r.before_value->>'etapa' in('recibido','entregado') then continue;end if;
   branch=r.after_value->>'sucursal_entrega';
   for x in select * from business_internal.order_materials(r.record_id::bigint) loop
    q=least(x.cantidad,greatest(0,business_internal.free_stock_before(x.codigo,branch)));
    if q>0 then expected=expected||jsonb_build_array(jsonb_build_object('codigo',x.codigo,'sucursal',branch,'direccion','out','cantidad',q));end if;
   end loop;
  end loop;

 elsif operation='sale.return' then
  for x in
   select h.numero,h.sucursal,parts.code,sum(i.cantidad*parts.qty) qty
   from business_internal.changed_records('notas_credito') r
   join public.notas_credito n on n.id=r.record_id and r.before_value is null
   join public.ventas h on h.numero=n.pedido_numero
   join public.nota_credito_items i on i.notas_credit_id=n.id
   join public.venta_items orig on orig.venta_numero=h.numero and orig.orden=(i.metadata->>'idx')::integer
   cross join lateral(
    select orig.codigo code,1::numeric qty where not orig.es_combo
    union all select c->>'codigo',(c->>'cantidad')::numeric from jsonb_array_elements(coalesce(orig.componentes,'[]')) c where orig.es_combo
   ) parts group by h.numero,h.sucursal,parts.code loop
    select to_jsonb(h) into s from public.ventas h where numero=x.numero;
    code=x.code;q=x.qty;
    select coalesce(sum(greatest(0,(z.before_value->>'comprado')::numeric-(z.after_value->>'comprado')::numeric)),0) into held from business_internal.changed_records('acopio_materiales') z where z.after_value->>'codigo'=code and z.after_value->>'acopio_id'=s->'metadata'->>'acopioId';
    select coalesce(sum(greatest(0,(business_internal.operation_before('acopio_materiales',m.id)->>'comprado')::numeric-(business_internal.operation_before('acopio_materiales',m.id)->>'retirado')::numeric)),0) into old_balance from public.acopio_materiales m where m.acopio_id=s->'metadata'->>'acopioId' and m.codigo=code;
    if held<>least(q,old_balance) then raise exception 'La devolución debe liberar exactamente la parte aún reservada del acopio.' using errcode='42501';end if;
    q=q-held;
    if exists(select 1 from public.productos p where p.codigo=code and p.por_encargo) and exists(select 1 from public.ordenes_compra oc join public.orden_compra_items i on i.orden_compra_id=oc.id where oc.id in(select jsonb_array_elements_text(coalesce(s->'encargo'->'ocIds','[]'))) and i.cantidad_recibida<i.cantidad) then q=0;end if;
    if q>0 then expected=expected||jsonb_build_array(jsonb_build_object('codigo',code,'sucursal',x.sucursal,'direccion','in','cantidad',q));end if;
  end loop;
 elsif operation='order.acopio' then
  for r in select * from business_internal.changed_records('pedidos_venta') loop
   if r.before_value->>'etapa'<>'recibido' or r.before_value->'metadata'?'acopioId' or not (r.after_value->'metadata'?'acopioId') then raise exception 'El pedido debe estar recibido y sin acopio anterior.' using errcode='22023';end if;
   branch=r.after_value->>'sucursal_entrega';
   if r.before_value->'entrega'->>'tipo'<>'acopio' then
    for x in select * from business_internal.order_materials(r.record_id::bigint) loop
     select coalesce(sum(m.cantidad),0) into q from public.movimientos_stock m where m.codigo=x.codigo and m.sucursal=branch and m.tipo='egreso' and m.observacion='Pedido PV-'||r.record_id||' (stock remanente por encargo)';
     select q+coalesce(sum(i.cantidad_recibida),0) into q from public.orden_compra_items i join public.ordenes_compra oc on oc.id=i.orden_compra_id where i.codigo=x.codigo and oc.id in(select jsonb_array_elements_text(coalesce(r.before_value->'encargo'->'ocIds','[]')));
     q=least(x.cantidad,q);
     if q>0 then expected=expected||jsonb_build_array(jsonb_build_object('codigo',x.codigo,'sucursal',branch,'direccion','in','cantidad',q));end if;
    end loop;
   end if;
  end loop;
 end if;

 -- New reservations must reproduce the materials of a real purchase.
 for r in select * from business_internal.changed_records('acopios') where before_value is null loop
  v=r.after_value;
  if v->>'pedido_venta_numero' is not null then
   s=business_internal.operation_after('pedidos_venta',v->>'pedido_venta_numero');
   select jsonb_agg(jsonb_build_object('codigo',m.codigo,'cantidad',m.cantidad)) into materials from business_internal.order_materials((v->>'pedido_venta_numero')::bigint) m;
   branch=s->>'sucursal_entrega';expected_balance=(s->>'total')::numeric;
   if operation not in('order.confirm','order.acopio') then raise exception 'Crear acopio requiere confirmar o convertir su pedido.' using errcode='42501';end if;
  else
   s=business_internal.operation_after('ventas',v->>'pedido_numero');
   select jsonb_agg(jsonb_build_object('codigo',m.codigo,'cantidad',m.cantidad)) into materials from business_internal.sale_materials((v->>'pedido_numero')::bigint) m;
   branch=s->>'sucursal';expected_balance=(s->>'total')::numeric-coalesce((s->'metadata'->'creditoNC'->>'monto')::numeric,0);
   if operation<>'sale.collect' or s->>'modalidad'<>'acopio' then raise exception 'Crear acopio exige cobrar su venta en modalidad acopio.' using errcode='42501';end if;
  end if;
  if s is null or v->>'cliente_id' is distinct from s->>'cliente_id' or v->>'sucursal' is distinct from branch or (v->>'total_venta')::numeric is distinct from expected_balance then raise exception 'El acopio debe conservar cliente, sucursal y total de su compra.' using errcode='42501';end if;
  if exists(with a as(select codigo,sum(comprado) qty from public.acopio_materiales where acopio_id=r.record_id group by codigo),
   e as(select m->>'codigo' codigo,sum((m->>'cantidad')::numeric) qty from jsonb_array_elements(materials) m group by 1)
   select 1 from a full join e using(codigo) where coalesce(a.qty,0)<>coalesce(e.qty,0)) then raise exception 'Los materiales en acopio deben coincidir con la compra.' using errcode='42501';end if;
  if exists(select 1 from public.acopios a where a.id<>r.record_id and ((v->>'pedido_numero' is not null and a.pedido_numero=(v->>'pedido_numero')::bigint) or (v->>'pedido_venta_numero' is not null and a.pedido_venta_numero=(v->>'pedido_venta_numero')::bigint))) then raise exception 'La compra ya tiene un acopio.' using errcode='23505';end if;
 end loop;
 for r in select * from business_internal.changed_records('acopio_materiales') where after_value is not null loop
  if not business_internal.finite_amount((r.after_value->>'comprado')::numeric) or not business_internal.finite_amount((r.after_value->>'retirado')::numeric) or (r.after_value->>'retirado')::numeric>(r.after_value->>'comprado')::numeric then raise exception 'Cantidades de acopio inválidas.' using errcode='22023';end if;
  if r.before_value is null and business_internal.operation_before('acopios',r.after_value->>'acopio_id') is not null then raise exception 'No se agregan materiales a una compra histórica.' using errcode='42501';end if;
 end loop;

 if exists(
  with a as(select material->>'codigo' code,material->>'sucursal' branch,material->>'direccion' direction,sum((material->>'cantidad')::numeric) qty from jsonb_array_elements(actual) material group by 1,2,3),
       e as(select material->>'codigo' code,material->>'sucursal' branch,material->>'direccion' direction,sum((material->>'cantidad')::numeric) qty from jsonb_array_elements(expected) material group by 1,2,3)
  select 1 from a full join e using(code,branch,direction) where coalesce(a.qty,0)<>coalesce(e.qty,0)
 ) then raise exception 'Los movimientos de stock no coinciden con la causa autorizada.' using errcode='42501';end if;

 for x in select distinct material->>'codigo' code,material->>'sucursal' branch from jsonb_array_elements(actual) material
   union select after_value->>'producto_codigo',after_value->>'sucursal' from business_internal.changed_records('stock_sucursal') loop
  select cantidad,id into balance,code from public.stock_sucursal where producto_codigo=x.code and sucursal=x.branch;
  old_balance=coalesce((business_internal.operation_before('stock_sucursal',code)->>'cantidad')::numeric,0);
  select coalesce(sum(case material->>'direccion' when 'out' then -(material->>'cantidad')::numeric else (material->>'cantidad')::numeric end),0) into delta from jsonb_array_elements(actual) material where material->>'codigo'=x.code and material->>'sucursal'=x.branch;
  if not business_internal.finite_amount(balance) or balance<>round(old_balance+delta,2) then raise exception 'El saldo de stock debe ser consecuencia atómica de sus movimientos.' using errcode='42501';end if;
  if operation not in('stock.adjust','acopio.retire','purchase.receive','order.acopio','sale.return') and delta<0 and -delta>greatest(0,business_internal.free_stock_before(x.code,x.branch)) then raise exception 'El stock está comprometido o es insuficiente.' using errcode='22023';end if;
 end loop;
end $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
