-- Retiro inmediato: el stock baja cuando el cliente retira, no al cobrar (pedido del dueño, 27/10/2026).
-- Al cobrar, lo vendido queda reservado en la entrega (metadata.reservado) y no se puede volver a vender.
-- Cada retiro en Despacho en mostrador descuenta del stock exactamente lo que baja la reserva (delivery.stock).

-- Stock libre = físico - acopios pendientes - retiros cobrados que todavía no salieron.
create or replace function business_internal.free_stock_before(product_code text,branch text) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce((business_internal.operation_before('stock_sucursal',s.id)->>'cantidad')::numeric,0)-
  coalesce((select sum(greatest(0,(business_internal.operation_before('acopio_materiales',m.id)->>'comprado')::numeric-(business_internal.operation_before('acopio_materiales',m.id)->>'retirado')::numeric))
   from public.acopio_materiales m join public.acopios a on a.id=m.acopio_id
   where m.codigo=product_code and a.sucursal=branch and business_internal.operation_before('acopios',a.id) is not null),0)-
  coalesce((select sum(greatest(0,(business_internal.operation_before('entregas',e.id)->'metadata'->'reservado'->>product_code)::numeric))
   from public.entregas e
   where e.sucursal=branch and e.metadata->'reservado' ? product_code),0)
 from (select coalesce((select id from public.stock_sucursal where producto_codigo=product_code and sucursal=branch),jsonb_build_array(product_code,branch)::text) id) s
$$;
revoke all on function business_internal.free_stock_before(text,text) from public,anon,authenticated;

create or replace function pg_temp.patch_function(signature text,replacements text[]) returns void language plpgsql as $$
declare d text=pg_get_functiondef(signature::regprocedure);i int;
begin
 for i in 1..array_length(replacements,1) by 2 loop
  if position(replacements[i+1] in d)>0 and position(replacements[i] in d)=0 then continue;end if;
  if position(replacements[i] in d)=0 then raise exception 'Patrón no encontrado en %: %',signature,replacements[i];end if;
  d=replace(d,replacements[i],replacements[i+1]);
 end loop;
 execute d;
end $$;

select pg_temp.patch_function('business_internal.validate_stock_operation(text)',array[
 -- Cobrar un retiro inmediato no mueve stock: exige stock libre y lo reserva completo en la entrega.
 $a$    if round(held,2)<>round(case when not assigned and r.after_value->>'modalidad'='reparto' then x.cantidad-q else 0 end,2) then raise exception 'Lo pendiente del reparto debe ser exactamente lo que no había en stock.' using errcode='42501';end if;$a$,
 $b$    if round(held,2)<>round(case when not assigned and r.after_value->>'modalidad'='reparto' then x.cantidad-q else 0 end,2) then raise exception 'Lo pendiente del reparto debe ser exactamente lo que no había en stock.' using errcode='42501';end if;
    if not assigned and r.after_value->>'modalidad'='retiro' then
     select coalesce(sum((e.after_value->'metadata'->'reservado'->>x.codigo)::numeric),0) into held from business_internal.changed_records('entregas') e where e.before_value is null and e.after_value->>'pedido_numero'=r.record_id;
     if round(held,2)<>round(x.cantidad,2) then raise exception 'Lo que se retira en mostrador queda reservado completo hasta el retiro.' using errcode='42501';end if;
     if x.cantidad>greatest(0,business_internal.free_stock_before(x.codigo,branch)) then raise exception 'El stock está comprometido o es insuficiente.' using errcode='42501';end if;
     q=0;
    end if;$b$,
 -- La reserva solo existe en retiros inmediatos y solo por artículos de esa venta.
 $a$   end loop;
  end loop;
 elsif operation='delivery.stock' then$a$,
 $b$   end loop;
   if exists(select 1 from business_internal.changed_records('entregas') e cross join jsonb_object_keys(coalesce(e.after_value->'metadata'->'reservado','{}')) k
     where e.before_value is null and e.after_value->>'pedido_numero'=r.record_id and (r.after_value->>'modalidad' is distinct from 'retiro' or k not in(select m.codigo from business_internal.sale_materials(r.record_id::bigint) m))) then
    raise exception 'La reserva de la entrega debe corresponder a los artículos del retiro.' using errcode='42501';
   end if;
  end loop;
 elsif operation='delivery.stock' then$b$,
 -- Tomar stock: baja lo que falta de un reparto (con stock libre) o lo reservado de un retiro.
 $a$   if exists(select 1 from jsonb_object_keys(coalesce(r.after_value->'metadata'->'faltantes','{}')) k where not coalesce(r.before_value->'metadata'->'faltantes','{}') ? k) then raise exception 'No se agregan faltantes a una entrega.' using errcode='42501';end if;
   for x in select f.key codigo,f.value::text::numeric cantidad from jsonb_each(coalesce(r.before_value->'metadata'->'faltantes','{}')) f loop
    q=x.cantidad-coalesce((r.after_value->'metadata'->'faltantes'->>x.codigo)::numeric,0);
    if q<0 or coalesce((r.after_value->'metadata'->'faltantes'->>x.codigo)::numeric,0)<0 then raise exception 'Lo que falta de una entrega no puede aumentar ni ser negativo.' using errcode='42501';end if;
    if q>0 then expected=expected||jsonb_build_array(jsonb_build_object('codigo',x.codigo,'sucursal',r.after_value->>'sucursal','direccion','out','cantidad',q));end if;
   end loop;$a$,
 $b$   for direction in select unnest(array['faltantes','reservado']) loop
    if exists(select 1 from jsonb_object_keys(coalesce(r.after_value->'metadata'->direction,'{}')) k where not coalesce(r.before_value->'metadata'->direction,'{}') ? k) then raise exception 'No se agregan artículos pendientes a una entrega.' using errcode='42501';end if;
    for x in select f.key codigo,f.value::text::numeric cantidad from jsonb_each(coalesce(r.before_value->'metadata'->direction,'{}')) f loop
     q=x.cantidad-coalesce((r.after_value->'metadata'->direction->>x.codigo)::numeric,0);
     if q<0 or coalesce((r.after_value->'metadata'->direction->>x.codigo)::numeric,0)<0 then raise exception 'Lo pendiente de una entrega no puede aumentar ni ser negativo.' using errcode='42501';end if;
     if direction='faltantes' and q>greatest(0,business_internal.free_stock_before(x.codigo,r.after_value->>'sucursal')) then raise exception 'No hay stock libre para lo que falta.' using errcode='42501';end if;
     if q>0 then expected=expected||jsonb_build_array(jsonb_build_object('codigo',x.codigo,'sucursal',r.after_value->>'sucursal','direccion','out','cantidad',q));end if;
    end loop;
   end loop;$b$,
 -- Lo reservado ya está descontado del stock libre: el retiro no compite con otras ventas.
 $a$operation not in('stock.adjust','acopio.retire','purchase.receive','order.acopio','sale.return')$a$,
 $b$operation not in('stock.adjust','acopio.retire','purchase.receive','order.acopio','sale.return','delivery.stock')$b$]);

-- Lo pendiente de una entrega (faltante o reserva) solo baja con delivery.stock; una reserva nueva
-- nace al cobrar; y no se marca Entregado mientras quede algo pendiente.
create or replace function business_internal.guard_delivery_shortage()
returns trigger language plpgsql security definer set search_path='' as $$
declare pending numeric;reserved numeric;
begin
 if auth.uid() is null then return new;end if;
 if tg_op='UPDATE' and (new.metadata->'faltantes' is distinct from old.metadata->'faltantes' or new.metadata->'reservado' is distinct from old.metadata->'reservado') and business_internal.current_operation()<>'delivery.stock' then
  raise exception 'Lo pendiente de la entrega se descuenta del stock desde Despacho.' using errcode='42501';
 end if;
 if tg_op='INSERT' and new.metadata ? 'reservado' and business_internal.current_operation()<>'sale.collect' and not exists(select 1 from public.entregas where id=new.id) then
  raise exception 'La reserva de un retiro se crea al cobrar la venta.' using errcode='42501';
 end if;
 select coalesce(sum(value::text::numeric),0) into pending from jsonb_each(coalesce(new.metadata->'faltantes','{}'));
 if pending>0 and new.estado in('listo_despacho','en_reparto','entregado') and (tg_op='INSERT' or new.estado is distinct from old.estado) then
  raise exception 'Falta mercadería: la entrega se despacha cuando llegue.' using errcode='22023';
 end if;
 select coalesce(sum(value::text::numeric),0) into reserved from jsonb_each(coalesce(new.metadata->'reservado','{}'));
 if reserved>0 and new.estado='entregado' then
  raise exception 'Para marcarla entregada, registrá el retiro: el stock se descuenta al retirar.' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function business_internal.guard_delivery_shortage() from public,anon,authenticated;
