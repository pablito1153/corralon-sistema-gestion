-- 21/12/2026 · Ofertas con tope de unidades (decisión del cliente): las fechas siguen siendo obligatorias y,
-- opcionalmente, la oferta tiene un tope de unidades vendidas. Termina lo que ocurra primero.
-- Cuentan las unidades de líneas de venta (no canceladas) y de pedidos confirmados que llevan esa oferta.
-- Una línea que no entra completa en lo que queda del tope se cobra sin esa oferta (nunca se parte).
alter table public.ofertas add column if not exists tope_unidades integer;
do $c$
begin
 if not exists(select 1 from pg_constraint where conname='ofertas_tope_unidades') then
  alter table public.ofertas add constraint ofertas_tope_unidades check (tope_unidades is null or tope_unidades>0);
 end if;
end $c$;
update business_internal.models set definition=jsonb_set(definition,'{columns,topeUnidades}','{"column":"tope_unidades","type":"integer","nullable":true}'::jsonb)
 where table_name='ofertas' and not (definition->'columns') ? 'topeUnidades';

create index if not exists venta_items_oferta_idx on public.venta_items((metadata->>'ofertaId')) where metadata ? 'ofertaId';
create index if not exists pedido_venta_items_oferta_idx on public.pedido_venta_items((metadata->>'ofertaId')) where metadata ? 'ofertaId';

-- Unidades ya vendidas con una oferta, sin contar la línea que se está calculando.
create or replace function business_internal.oferta_unidades_vendidas(offer text,except_line text) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce(sum(u.cantidad),0) from (
  select i.cantidad from public.venta_items i join public.ventas v on v.numero=i.venta_numero
   where i.metadata->>'ofertaId'=offer and v.estado<>'cancelado' and i.id is distinct from except_line
  union all
  select i.cantidad from public.pedido_venta_items i join public.pedidos_venta v on v.numero=i.pedido_numero
   where i.metadata->>'ofertaId'=offer and v.etapa in('solicitado','recibido','entregado') and i.id is distinct from except_line) u;
$$;
revoke all on function business_internal.oferta_unidades_vendidas(text,text) from public,anon,authenticated;

-- Igual que oferta_precio(4 args) pero respeta el tope: bloquea la oferta (por transacción) para que dos ventas
-- simultáneas no pasen el tope, y si la línea no entra sigue con la próxima oferta más barata.
create or replace function business_internal.oferta_precio(product_code text,base_price numeric,branch text,today date,qty numeric,line_id text) returns table(oferta_id text,precio numeric)
language plpgsql volatile security definer set search_path='' as $$
declare o record;
begin
 for o in select f.id,x.p,f.tope_unidades from public.ofertas f
   cross join lateral (select greatest(0,case f.tipo when 'porcentaje' then round(base_price*(1-f.valor/100)) else f.valor end) p) x
   where f.activa and f.producto_codigo=product_code and today between f.desde and f.hasta
    and (coalesce(cardinality(f.sucursales),0)=0 or branch=any(f.sucursales)) and x.p<base_price
   order by x.p,f.id loop
  if o.tope_unidades is not null then
   perform pg_advisory_xact_lock(hashtextextended('peuser.oferta:'||o.id,0));
   if business_internal.oferta_unidades_vendidas(o.id,line_id)+coalesce(qty,0)>o.tope_unidades then continue;end if;
  end if;
  oferta_id=o.id;precio=o.p;return next;return;
 end loop;
end $$;
revoke all on function business_internal.oferta_precio(text,numeric,text,date,numeric,text) from public,anon,authenticated;

do $migration$
declare src text;
 o_old text:='business_internal.oferta_precio(p.codigo,price,doc_branch,today)';
 o_new text:='business_internal.oferta_precio(p.codigo,price,doc_branch,today,qty,line->>''id'')';
begin
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='canonical_line';
 if position(o_new in src)=0 then
  src=replace(src,E'\r','');
  if position(o_old in src)=0 or position('qty' in src)=0 then raise exception 'canonical_line no tiene la forma esperada (ofertas con tope)';end if;
  execute replace(src,o_old,o_new);
 end if;
end $migration$;
