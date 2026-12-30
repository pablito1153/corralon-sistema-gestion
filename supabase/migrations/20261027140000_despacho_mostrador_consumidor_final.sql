-- Correcciones de Punto de venta y Despacho (27/10/2026):
-- 1) Cliente fijo "Consumidor final": sin cuenta corriente, sin pago pendiente y sin acopio.
-- 2) Módulo nuevo "Despacho en mostrador" (lo que el cliente retira); "Despacho" pasa a ser Despacho a domicilio.
-- 3) Reparto vendido sin stock: al cobrar sale lo que hay y el resto queda como faltante de la entrega;
--    Despacho lo toma del stock cuando llega (operación delivery.stock).

-- 1) Consumidor final.
insert into public.clientes(id,nombre,dni,telefono,email,direccion,localidad,limite_credito,zona_id,ubicacion,metadata)
values('consumidor-final','Consumidor final','','','','','',0,null,'','{"sistema":true}'::jsonb)
on conflict(id) do nothing;

create or replace function business_internal.protect_final_consumer()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then return coalesce(new,old);end if;
 if tg_table_name='clientes' then
  if tg_op='DELETE' and old.id='consumidor-final' then raise exception 'El cliente Consumidor final no se elimina.' using errcode='42501';end if;
  if tg_op='UPDATE' and old.id='consumidor-final' and business_internal.record_value(to_jsonb(new)) is distinct from business_internal.record_value(to_jsonb(old)) then
   raise exception 'El cliente Consumidor final no se modifica.' using errcode='42501';
  end if;
  return coalesce(new,old);
 end if;
 if new.cliente_id='consumidor-final' and (new.modalidad='acopio' or new.estado='pendiente_pago' or new.condicion='ctacte') then
  raise exception 'Consumidor final se cobra completo: sin acopio, sin pago pendiente y sin cuenta corriente.' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function business_internal.protect_final_consumer() from public,anon,authenticated;
drop trigger if exists protect_final_consumer on public.clientes;
create trigger protect_final_consumer before update or delete on public.clientes
for each row execute function business_internal.protect_final_consumer();
drop trigger if exists protect_final_consumer on public.ventas;
create trigger protect_final_consumer before insert or update on public.ventas
for each row execute function business_internal.protect_final_consumer();

-- 2) Despacho en mostrador: lo ven los roles que ya tenían Despacho y lee los mismos datos.
update public.roles set modulos=array_append(modulos,'mostrador')
where 'entregas'=any(modulos) and not 'mostrador'=any(modulos);

update business_internal.models
set definition=jsonb_set(definition,'{read}',(definition->'read')||'["mostrador"]'::jsonb)
where definition->'read' ? 'entregas' and not definition->'read' ? 'mostrador';

-- 3) Operación delivery.stock: quién la usa, qué tablas toca y qué movimiento de stock exige.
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

select pg_temp.patch_function('business_internal.operation_table_allowed(text,text)',array[
 $a$"delivery.edit":[$a$,$b$"delivery.stock":["entregas","stock_sucursal","movimientos_stock"],"delivery.edit":[$b$]);
select pg_temp.patch_function('business_internal.authorize_operation(text)',array[
 $a$ when 'delivery.edit' then$a$,$b$ when 'delivery.stock' then array['entregaEstado','hojaReparto'] when 'delivery.edit' then$b$]);

select pg_temp.patch_function('business_internal.validate_stock_operation(text)',array[
 -- Reparto: se descuenta solo el stock libre; lo que falta queda, exacto, en la entrega nueva.
 $a$    if exists(select 1 from public.productos p where p.codigo=x.codigo and p.por_encargo) and
      not exists(select 1 from public.venta_items i where i.venta_numero=r.record_id::bigint and i.codigo=x.codigo and coalesce((i.metadata->>'ventaStock')::boolean,false)) then q=least(q,greatest(0,business_internal.free_stock_before(x.codigo,branch)));end if;$a$,
 $b$    assigned=exists(select 1 from public.productos p where p.codigo=x.codigo and p.por_encargo) and
      not exists(select 1 from public.venta_items i where i.venta_numero=r.record_id::bigint and i.codigo=x.codigo and coalesce((i.metadata->>'ventaStock')::boolean,false));
    if assigned or r.after_value->>'modalidad'='reparto' then q=least(q,greatest(0,business_internal.free_stock_before(x.codigo,branch)));end if;
    select coalesce(sum((e.after_value->'metadata'->'faltantes'->>x.codigo)::numeric),0) into held from business_internal.changed_records('entregas') e where e.before_value is null and e.after_value->>'pedido_numero'=r.record_id;
    if round(held,2)<>round(case when not assigned and r.after_value->>'modalidad'='reparto' then x.cantidad-q else 0 end,2) then raise exception 'Lo pendiente del reparto debe ser exactamente lo que no había en stock.' using errcode='42501';end if;$b$,
 -- Tomar del stock lo que faltaba: sale exactamente lo que baja el faltante de cada entrega.
 $a$ elsif operation='acopio.retire' then$a$,
 $b$ elsif operation='delivery.stock' then
  for r in select * from business_internal.changed_records('entregas') loop
   if r.before_value is null or r.after_value is null then raise exception 'Tomar stock no crea ni borra entregas.' using errcode='42501';end if;
   if exists(select 1 from jsonb_object_keys(coalesce(r.after_value->'metadata'->'faltantes','{}')) k where not coalesce(r.before_value->'metadata'->'faltantes','{}') ? k) then raise exception 'No se agregan faltantes a una entrega.' using errcode='42501';end if;
   for x in select f.key codigo,f.value::text::numeric cantidad from jsonb_each(coalesce(r.before_value->'metadata'->'faltantes','{}')) f loop
    q=x.cantidad-coalesce((r.after_value->'metadata'->'faltantes'->>x.codigo)::numeric,0);
    if q<0 or coalesce((r.after_value->'metadata'->'faltantes'->>x.codigo)::numeric,0)<0 then raise exception 'Lo que falta de una entrega no puede aumentar ni ser negativo.' using errcode='42501';end if;
    if q>0 then expected=expected||jsonb_build_array(jsonb_build_object('codigo',x.codigo,'sucursal',r.after_value->>'sucursal','direccion','out','cantidad',q));end if;
   end loop;
  end loop;
 elsif operation='acopio.retire' then$b$]);

-- Lo que falta de un reparto solo baja tomando el stock, y sin mercadería completa no se despacha.
create or replace function business_internal.guard_delivery_shortage()
returns trigger language plpgsql security definer set search_path='' as $$
declare pending numeric;
begin
 if auth.uid() is null then return new;end if;
 if tg_op='UPDATE' and new.metadata->'faltantes' is distinct from old.metadata->'faltantes' and business_internal.current_operation()<>'delivery.stock' then
  raise exception 'Lo que falta de la entrega se descuenta tomando el stock desde Despacho.' using errcode='42501';
 end if;
 select coalesce(sum(value::text::numeric),0) into pending from jsonb_each(coalesce(new.metadata->'faltantes','{}'));
 if pending>0 and new.estado in('listo_despacho','en_reparto','entregado') and (tg_op='INSERT' or new.estado is distinct from old.estado) then
  raise exception 'Falta mercadería: la entrega se despacha cuando llegue.' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function business_internal.guard_delivery_shortage() from public,anon,authenticated;
drop trigger if exists guard_delivery_shortage on public.entregas;
create trigger guard_delivery_shortage before insert or update on public.entregas
for each row execute function business_internal.guard_delivery_shortage();
