-- Una OC cancelada no deja deuda con el proveedor. Como los asientos no se borran ni se editan,
-- lo que quedaba por pagar de su factura se anula con una nota de crédito vinculada a la OC.
do $migration$
declare src text; args text;
begin
 -- Cancelar un pedido por encargo cancela sus OC: también registra esa anulación.
 select p.prosrc into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='operation_table_allowed';
 if position('"order.cancel":["pedidos_venta","ordenes_compra",' in src)=0 then raise exception 'operation_table_allowed no tiene la forma esperada';end if;
 src=replace(src,'"order.cancel":["pedidos_venta","ordenes_compra",','"order.cancel":["pedidos_venta","ordenes_compra","movimientos_proveedor",');
 execute format('create or replace function business_internal.operation_table_allowed(operation text, model_table text) returns boolean language sql immutable set search_path to %L as %L','',src);

 select p.prosrc into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_provider_operations';
 if position('  if p->>''tipo''=''factura'' and abs(' in src)=0 then raise exception 'validate_provider_operations no tiene la forma esperada';end if;
 src=replace(src,'  if p->>''tipo''=''factura'' and abs(',
$add$  if p->>'tipo'='nota_credito' and r.before_value is null then
   if p->>'oc_id' is null or coalesce(business_internal.operation_after('ordenes_compra',p->>'oc_id')->>'estado','')<>'cancelada' then raise exception 'La nota de crédito anula la factura de una orden cancelada.' using errcode='42501';end if;
   if (p->>'total')::numeric<=0 or (p->>'total')::numeric>(
     select coalesce(sum(case when m.tipo='factura' then m.total else -m.total end),0) from public.movimientos_proveedor m where m.oc_id=p->>'oc_id' and m.id<>r.record_id)+0.01 then raise exception 'La nota de crédito no puede superar lo pendiente de la orden.' using errcode='22023';end if;
  end if;
  if p->>'tipo'='factura' and abs($add$);
 select pg_get_function_identity_arguments(p.oid) into args from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_provider_operations';
 execute format('create or replace function business_internal.validate_provider_operations(%s) returns void language plpgsql security definer set search_path to %L as %L',args,'',src);
end $migration$;

-- Corrige las OC que ya se habían cancelado con su factura provisoria pendiente.
insert into public.movimientos_proveedor(id,proveedor_id,tipo,fecha,comprobante,total,oc_id,detalle,usuario,orden)
select 'pm_'||gen_random_uuid(), oc.proveedor_id, 'nota_credito', (now() at time zone 'America/Argentina/Buenos_Aires')::date,
       'Anulación OC-'||oc.numero, s.pendiente, oc.id, 'OC-'||oc.numero||' cancelada: se anula la factura a confirmar', 'Sistema',
       (select coalesce(max(orden),0) from public.movimientos_proveedor)+row_number() over (order by oc.numero)
from public.ordenes_compra oc
join lateral (select sum(case when m.tipo='factura' then m.total else -m.total end) pendiente from public.movimientos_proveedor m where m.oc_id=oc.id) s on true
where oc.estado='cancelada' and s.pendiente>0;
