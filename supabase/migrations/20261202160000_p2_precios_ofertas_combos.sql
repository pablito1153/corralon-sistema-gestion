-- P2 · Precios, ofertas, combos y venta bajo costo (decisiones D5, D6, D8 y la de «venta por debajo del costo»).
-- Todo lo decide y valida el servidor; el navegador solo propone. Aditiva y reversible: sin configurar nada, los
-- artículos, combos y ventas existentes se comportan exactamente igual (columnas nulas / tabla vacía).
--  1) productos.margen_pct (D6): precio manual por canal > margen individual del artículo > margen de la lista.
--  2) ofertas (D5): porcentaje o precio fijo, vigencia, alcance por sucursal; una por línea (nunca acumuladas con
--     otra oferta ni con el descuento por cantidad: se aplica el MENOR precio) y jamás por encima del precio base.
--  3) combos (R13/R15/D8): archivado, tope de unidades vendibles y vigencia; validado al vender (la operación ya está
--     serializada por el bloqueo global, así que dos ventas simultáneas no superan el tope).
--  4) venta bajo costo: se rechaza salvo autorización explícita del Dueño o Administrador general con motivo
--     (contexto `ventaBajoCosto`), auditada.

-- 1) Margen individual -------------------------------------------------------------------------------------
alter table public.productos add column if not exists margen_pct numeric check (margen_pct is null or (margen_pct>=0 and margen_pct<=1000));
update business_internal.models set definition=jsonb_set(definition,'{columns,margenPct}','{"type":"numeric","column":"margen_pct","nullable":true}'::jsonb)
 where table_name='productos' and not (definition->'columns') ? 'margenPct';

create or replace function business_internal.product_price(product public.productos,channel text) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce(
  nullif((l.overrides->>(product).codigo)::numeric,0),
  round(((product).costo*(1+coalesce((product).margen_pct,l.margen_pct,0)/100))/10)*10)
 from public.listas_precios l where l.id=channel;
$$;

-- 2) Ofertas -------------------------------------------------------------------------------------------------
create table if not exists public.ofertas(
 id text primary key,
 producto_codigo text not null references public.productos(codigo),
 tipo text not null check (tipo in('porcentaje','precio_fijo')),
 valor numeric not null check (valor>0),
 desde date not null,
 hasta date not null,
 sucursales text[] not null default '{}',
 activa boolean not null default true,
 motivo text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 constraint ofertas_vigencia check (hasta>=desde),
 constraint ofertas_porcentaje check (tipo<>'porcentaje' or valor<100)
);
alter table public.ofertas enable row level security;
revoke all on public.ofertas from public,anon,authenticated;
grant select on public.ofertas to authenticated;
create index if not exists ofertas_producto_idx on public.ofertas(producto_codigo,desde,hasta) where activa;

insert into business_internal.models(table_name,definition,priority)
 select 'ofertas','{"path":"ofertas","table":"ofertas","key":"id","columns":{"id":{"column":"id","type":"text"},"productoCodigo":{"column":"producto_codigo","type":"text"},"tipo":{"column":"tipo","type":"text"},"valor":{"column":"valor","type":"numeric"},"desde":{"column":"desde","type":"date"},"hasta":{"column":"hasta","type":"date"},"sucursales":{"column":"sucursales","type":"text[]"},"activa":{"column":"activa","type":"boolean"},"motivo":{"column":"motivo","type":"text"}},"omit":[],"read":[],"write":["editarListas"],"scope":null,"kind":"array"}'::jsonb,
  (select max(priority)+1 from business_internal.models)
 where not exists(select 1 from business_internal.models where table_name='ofertas');

do $setup$
begin
 drop policy if exists business_read on public.ofertas;
 create policy business_read on public.ofertas for select to authenticated using(public.business_row_read_allowed('ofertas',to_jsonb(ofertas)));
 drop trigger if exists audit_change on public.ofertas;
 create trigger audit_change after insert or update or delete on public.ofertas for each row execute function business_internal.audit_row();
 drop trigger if exists touch_revision on public.ofertas;
 create trigger touch_revision before update on public.ofertas for each row execute function business_internal.touch_row();
 drop trigger if exists security_operation on public.ofertas;
 create trigger security_operation before insert or update or delete on public.ofertas for each row execute function business_internal.operation_guard();
end $setup$;

-- La oferta vigente que da el menor precio (estrictamente menor que el actual) para el artículo y la sucursal.
create or replace function business_internal.oferta_precio(product_code text,base_price numeric,branch text,today date) returns table(oferta_id text,precio numeric)
language sql stable security definer set search_path='' as $$
 select o.id,x.p from public.ofertas o
 cross join lateral (select greatest(0,case o.tipo when 'porcentaje' then round(base_price*(1-o.valor/100)) else o.valor end) p) x
 where o.activa and o.producto_codigo=product_code and today between o.desde and o.hasta
  and (coalesce(cardinality(o.sucursales),0)=0 or branch=any(o.sucursales)) and x.p<base_price
 order by x.p,o.id limit 1;
$$;
revoke all on function business_internal.oferta_precio(text,numeric,text,date) from public,anon,authenticated;

-- 3) Combos --------------------------------------------------------------------------------------------------
alter table public.combos add column if not exists archivado boolean not null default false;
alter table public.combos add column if not exists tope_unidades integer check (tope_unidades is null or tope_unidades>=0);
alter table public.combos add column if not exists vigente_desde date;
alter table public.combos add column if not exists vigente_hasta date;
do $m$
declare k text;
begin
 foreach k in array array['archivado:boolean:archivado:f','topeUnidades:integer:tope_unidades:t','vigenteDesde:date:vigente_desde:t','vigenteHasta:date:vigente_hasta:t'] loop
  update business_internal.models set definition=jsonb_set(definition,array['columns',split_part(k,':',1)],jsonb_build_object('type',split_part(k,':',2),'column',split_part(k,':',3))||case when split_part(k,':',4)='t' then '{"nullable":true}'::jsonb else '{}'::jsonb end)
   where table_name='combos' and not (definition->'columns') ? split_part(k,':',1);
 end loop;
end $m$;

-- 4) Venta bajo costo ----------------------------------------------------------------------------------------
create or replace function business_internal.check_below_cost(kind text,doc_number bigint,net_revenue numeric) returns void
language plpgsql security definer set search_path='' as $$
declare cost_total numeric;ctx jsonb;ex jsonb;actor record;motivo text;
begin
 if kind='ventas' then select coalesce(sum(cantidad*coalesce(costo,0)),0) into cost_total from public.venta_items where venta_numero=doc_number;
 else select coalesce(sum(cantidad*coalesce(costo,0)),0) into cost_total from public.pedido_venta_items where pedido_numero=doc_number;end if;
 if net_revenue+0.5>=cost_total then return;end if;
 ctx=coalesce(nullif(current_setting('peuser.operation_context',true),'')::jsonb,'{}'::jsonb);ex=ctx->'ventaBajoCosto';
 select id,rol_id,nombre into actor from public.perfiles where id=auth.uid() and activo;
 motivo=btrim(coalesce(ex->>'motivo',''));
 if ex is null or actor.id is null or actor.rol_id not in('dueno','admin_general') or length(motivo)<10 then
  raise exception 'La venta queda por debajo del costo (ingreso % contra costo %): solo el Dueño o el Administrador general pueden autorizarla, con un motivo.',round(net_revenue),round(cost_total) using errcode='42501';
 end if;
 if length(motivo)>500 then raise exception 'El motivo es demasiado largo.' using errcode='22023';end if;
 if not exists(select 1 from public.auditoria where tabla=kind and registro=doc_number::text and accion='venta.bajo_costo') then
  insert into public.auditoria(tabla,registro,operacion,usuario_id,antes,despues,accion)
   values(kind,doc_number::text,'UPDATE',actor.id,jsonb_build_object('costo',cost_total),jsonb_build_object('ingreso',net_revenue,'motivo',motivo,'autorizadoPor',actor.nombre),'venta.bajo_costo');
 end if;
end $$;
revoke all on function business_internal.check_below_cost(text,bigint,numeric) from public,anon,authenticated;

-- 5) Conexión con el cálculo canónico de líneas y con la normalización de ventas ---------------------------------
do $migration$
declare src text;
 d_old text:='combo_id text;frozen jsonb;';
 d_new text:='combo_id text;frozen jsonb;sold numeric;doc_branch text;today date=(clock_timestamp() at time zone ''America/Argentina/Buenos_Aires'')::date;base_price numeric;offer_id text;offer_price numeric;pre_offer numeric;';
 c_old text:='  if c.id is null then raise exception ''Combo inválido o inactivo.'' using errcode=''22023'';end if;';
 c_new text:='  if c.id is null or c.archivado then raise exception ''Combo inválido, inactivo o archivado.'' using errcode=''22023'';end if;
  if (c.vigente_desde is not null and today<c.vigente_desde) or (c.vigente_hasta is not null and today>c.vigente_hasta) then raise exception ''El combo está fuera de su vigencia.'' using errcode=''22023'';end if;
  if c.tope_unidades is not null then
   select coalesce(sum(u.cantidad),0) into sold from (
    select i.cantidad from public.venta_items i join public.ventas v on v.numero=i.venta_numero where i.es_combo and i.codigo=c.id and v.estado<>''cancelado'' and i.id is distinct from (line->>''id'')
    union all
    select i.cantidad from public.pedido_venta_items i join public.pedidos_venta v on v.numero=i.pedido_numero where coalesce((i.metadata->>''esCombo'')::boolean,false) and i.metadata->>''comboId''=c.id and v.etapa in(''solicitado'',''recibido'',''entregado'') and i.id is distinct from (line->>''id'')) u;
   if sold+qty>c.tope_unidades then raise exception ''El combo se agotó: quedan % unidades.'',greatest(0,c.tope_unidades-sold) using errcode=''22023'';end if;
  end if;';
 p_old text:='  price=business_internal.product_price(p,channel);cost_value=p.costo;';
 p_new text:='  price=business_internal.product_price(p,channel);cost_value=p.costo;base_price=price;';
 t_old text:='   if tier is not null then price=least(price,tier);end if;
  end if;';
 t_new text:='   if tier is not null then price=least(price,tier);end if;
  end if;
  -- D5: una sola oferta por línea, sin acumular con el descuento por cantidad (gana el menor precio) y nunca por encima del precio base.
  select sucursal into doc_branch from public.ventas where numero=(line->>''venta_numero'')::bigint;
  if doc_branch is null then select sucursal into doc_branch from public.pedidos_venta where numero=(line->>''pedido_numero'')::bigint;end if;
  select o.oferta_id,o.precio into offer_id,offer_price from business_internal.oferta_precio(p.codigo,price,doc_branch,today) o;
  pre_offer=price;
  if offer_id is not null then price=offer_price;end if;';
 f_old text:=' if frozen is not null then';
 f_new text:=' if frozen is not null then offer_id=null;';
 k_old text:=$k$ if public.business_can('verPrecios') and (line->>'precio')::numeric is distinct from price then raise exception$k$;
 k_new text:=$k$ if public.business_can('verPrecios') and (line->>'precio')::numeric is distinct from price and (offer_id is null or (line->>'precio')::numeric is distinct from pre_offer) then raise exception$k$;
 m_old text:=' line=jsonb_set(line,''{precio}'',to_jsonb(price));';
 m_new text:=' line=jsonb_set(line,''{precio}'',to_jsonb(price));
 if offer_id is not null then line=jsonb_set(line,''{metadata}'',coalesce(line->''metadata'',''{}'')||jsonb_build_object(''ofertaId'',offer_id,''precioBase'',base_price));end if;';
begin
 -- Tolerante a finales de línea CRLF del archivo.
 t_old=replace(t_old,E'','');t_new=replace(t_new,E'','');c_new=replace(c_new,E'','');m_new=replace(m_new,E'','');
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='canonical_line';
 if position('oferta_precio' in src)=0 then
  src=replace(src,E'\r','');
  if position(d_old in src)=0 or position(c_old in src)=0 or position(p_old in src)=0 or position(t_old in src)=0 or position(f_old in src)=0 or position(m_old in src)=0 or position(k_old in src)=0 then raise exception 'canonical_line no tiene la forma esperada (%)',array[position(d_old in src),position(c_old in src),position(p_old in src),position(t_old in src),position(f_old in src),position(m_old in src),position(k_old in src)];end if;
  src=replace(replace(replace(replace(replace(replace(replace(src,d_old,d_new),c_old,c_new),p_old,p_new),t_old,t_new),f_old,f_new),m_old,m_new),k_old,k_new);
  execute src;
 end if;
end $migration$;

do $migration$
declare src text;
 v_old text:='update public.ventas set subtotal=sub,descuento=discount_value,total=sub-discount_value+shipping where numero=row_value.n;';
 v_new text:='update public.ventas set subtotal=sub,descuento=discount_value,total=sub-discount_value+shipping where numero=row_value.n;
  perform business_internal.check_below_cost(''ventas'',row_value.n,sub-discount_value);';
 p_old text:='update public.pedidos_venta set subtotal=sub,descuento=discount_value,flete_monto=shipping,total=sub-discount_value+shipping where numero=row_value.n;';
 p_new text:='update public.pedidos_venta set subtotal=sub,descuento=discount_value,flete_monto=shipping,total=sub-discount_value+shipping where numero=row_value.n;
  perform business_internal.check_below_cost(''pedidos_venta'',row_value.n,sub-discount_value);';
begin
 v_new=replace(v_new,E'','');p_new=replace(p_new,E'','');
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='normalize_sales';
 if position('check_below_cost' in src)=0 then
  src=replace(src,E'\r','');
  if position(v_old in src)=0 or position(p_old in src)=0 then raise exception 'normalize_sales no tiene la forma esperada';end if;
  execute replace(replace(src,v_old,v_new),p_old,p_new);
 end if;
end $migration$;

-- 6) La nueva tabla participa de la operación de edición de datos.
do $migration$
declare src text;
begin
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='operation_table_allowed';
 if position('"ofertas"' in src)=0 then
  if position('"listas_precios","descuentos_cantidad"' in src)=0 then raise exception 'operation_table_allowed (ofertas) no tiene la forma esperada';end if;
  execute replace(src,'"listas_precios","descuentos_cantidad"','"listas_precios","ofertas","descuentos_cantidad"');
 end if;
end $migration$;
