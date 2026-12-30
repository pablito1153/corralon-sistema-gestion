-- P1 Fase 2 (23/11/2026): load_business_data por conjuntos (set-based).
-- ESTADO: verificada en una base local descartable; NO aplicada a producción (requiere autorización).
--
-- Problema medido: el bucle fila por fila de load_business_data llamaba, POR FILA, a row_in_scope (que para las tablas hijas
-- ejecutaba una consulta dinámica al padre con "clave::text = $1": el cast anula el índice => recorrido completo => O(n²)),
-- a business_branch_allowed y 3–6 veces a business_can (join perfiles/roles). 5× filas => 18× tiempo.
--
-- Solución: (1) las banderas del rol (verCostos, verPrecios, verMontos, module:pos, cierreFinalCaja, sueldosGestionar, sucursales
-- permitidas, preventista, dueño activo) se calculan UNA vez; (2) el alcance de cada tabla se genera como un predicado SQL
-- (conjuntos hash en vez de una consulta por fila) con exactamente la lógica de row_in_scope; (3) las proyecciones de seguridad
-- (redact_costs, redact_money, pos_shipping_projection, cash_projection) se aplican con las mismas funciones, encadenadas en SQL.
-- load_business_data y load_rows (Fase 1, usada por sync_changes) comparten ahora UNA sola implementación (load_tables).
-- La función anterior se conserva como business_internal.load_business_data_v1() SOLO como referencia de equivalencia (pruebas).
-- No cambia ninguna regla de escritura ni el contrato JSON.

-- 0) Referencia de equivalencia: copia exacta de la función vigente.
do $m$
declare d text;
begin
 if to_regprocedure('business_internal.load_business_data_v1()') is null then
  d=pg_get_functiondef('public.load_business_data()'::regprocedure);
  if (length(d)-length(replace(d,'FUNCTION public.load_business_data()','')))<>length('FUNCTION public.load_business_data()') then raise exception 'load_business_data no tiene la forma esperada';end if;
  execute replace(d,'FUNCTION public.load_business_data()','FUNCTION business_internal.load_business_data_v1()');
 end if;
end $m$;

-- 1) cash_projection con banderas precalculadas (mismo cuerpo, sin business_can por fila).
create or replace function business_internal.cash_projection_flags(model_table text,original jsonb,projected jsonb,can_final boolean,can_montos boolean,can_costos boolean) returns jsonb
language plpgsql stable set search_path='' as $$
begin
 if model_table='cierres_caja' then
  if can_final or can_montos then return case when can_costos then original else business_internal.redact_costs(original) end;end if;
  projected=projected-array['esperado','diferencia','recontado','otros_medios'];
  projected=jsonb_set(projected,'{metadata}',coalesce(projected->'metadata','{}')-array['detalleCierre','movimientos','diferenciaControl','otrosMedios','transfPendientes']);
 elsif model_table='caja_movimientos' and not(can_montos or can_final) then
  projected=projected||jsonb_build_object('monto',0,'metadata',business_internal.redact_money(coalesce(projected->'metadata','{}')));
 end if;
 return projected;
end $$;

-- 2) Acceso a sucursales como expresión SQL con constantes (equivale a business_branch_allowed(x)).
create or replace function business_internal.branch_sql(expr text,p_active boolean,p_all boolean,p_branches text[]) returns text
language sql immutable set search_path='' as $$
 select case when not p_active then 'false' when p_all then 'true' else format('(%s = any(%L::text[]))',expr,p_branches) end
$$;

-- 3) Alcance de fila como predicado SQL. Reproduce row_in_scope(model,row) sobre la expresión jsonb j.
create or replace function business_internal.scope_sql(model jsonb,j text,depth int,uid text,p_active boolean,p_all boolean,p_branches text[],p_owner boolean,is_prev boolean) returns text
language plpgsql stable set search_path='' as $$
declare parts text[]=array['true']; tbl text=model->>'table'; col text; sec text; b text; pm jsonb; pcol text; pkey text; pv text; a text; jl text; emp text;
begin
 if is_prev then
  if tbl in('ventas','pedidos_venta') then parts=parts||format('((%s->>''vendedor_id'') is not distinct from %s)',j,quote_nullable(uid));end if;
  if tbl='presupuestos' then parts=parts||format('(coalesce(%1$s->>''created_by'',%1$s->''metadata''->>''vendedorId'') is not distinct from %2$s)',j,quote_nullable(uid));end if;
  if tbl='movimientos_caja' then parts=parts||format('exists(select 1 from public.ventas v where v.numero=(%s->>''pedido_numero'')::bigint and v.vendedor_id::text is not distinct from %s)',j,quote_nullable(uid));end if;
 end if;
 if model->>'scope' is not null then
  col=model->'columns'->(model->>'scope')->>'column';
  b=format('(%s->>%L)',j,col);
  if model->>'secondaryScope' is not null then
   sec=format('(%s->>%L)',j,model->'columns'->(model->>'secondaryScope')->>'column');
   parts=parts||format('(case when coalesce(%1$s,'''')='''' then %2$s else (%3$s or %4$s) end)',b,p_owner::text,business_internal.branch_sql(b,p_active,p_all,p_branches),business_internal.branch_sql(sec,p_active,p_all,p_branches));
  else
   parts=parts||format('(case when coalesce(%1$s,'''')='''' then %2$s else %3$s end)',b,p_owner::text,business_internal.branch_sql(b,p_active,p_all,p_branches));
  end if;
 elsif model->>'kind'='child' then
  select definition into pm from business_internal.models where table_name=model->>'parent';
  pcol=model->'columns'->'__parent'->>'column';pkey=pm->'columns'->(pm->>'key')->>'column';
  pv=format('(%s->>%L)',j,pcol);a='p'||(depth+1);jl='l'||(depth+1);
  parts=parts||format('(%1$s is null or %1$s not in (select %2$I.%3$I::text from public.%4$I %2$I) or %1$s in (select %2$I.%3$I::text from public.%4$I %2$I cross join lateral (select to_jsonb(%2$I) as j) %5$I where %6$s))',
   pv,a,pkey,model->>'parent',jl,business_internal.scope_sql(pm,jl||'.j',depth+1,uid,p_active,p_all,p_branches,p_owner,is_prev));
 else
  emp=format('coalesce(%1$s->>''empleado_id'',%1$s->>''chofer_id'')',j);
  parts=parts||format('(%1$s is null or %1$s not in (select e.id from public.empleados e where e.sucursal is not null) or %1$s in (select e.id from public.empleados e where e.sucursal is not null and %2$s))',emp,business_internal.branch_sql('e.sucursal',p_active,p_all,p_branches));
 end if;
 return '('||array_to_string(parts,' and ')||')';
end $$;

-- 4) Carga por conjuntos. spec = null => todas las tablas; spec = {tabla:[ids]} => solo esas filas.
create or replace function business_internal.load_tables(spec jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare model record; keys text[]=array[]::text[]; vals jsonb[]=array[]::jsonb[]; rows jsonb; key_col text; sql text; scope text; steps text; cur text; n int; ids text[];
 uid text; p_active boolean=false; p_all boolean=false; p_branches text[]; p_owner boolean; is_prev boolean;
 c_costos boolean; c_precios boolean; c_montos boolean; c_pos boolean; c_final boolean; c_sueldos boolean;
begin
 perform public.get_business_identity();
 uid=(select auth.uid())::text;
 select p.activo,p.todas_sucursales into p_active,p_all from public.perfiles p where p.id=(select auth.uid());
 p_active=coalesce(p_active,false);p_all=coalesce(p_all,false);
 select coalesce(array_agg(s.sucursal_id),array[]::text[]) into p_branches from public.usuario_sucursales s where s.usuario_id=(select auth.uid());
 p_owner=exists(select 1 from public.perfiles where id=(select auth.uid()) and rol_id='dueno' and activo);
 is_prev=exists(select 1 from public.perfiles where id=(select auth.uid()) and rol_id='preventista');
 c_costos=public.business_can('verCostos');c_precios=public.business_can('verPrecios');c_montos=public.business_can('verMontos');
 c_pos=public.business_can('module:pos');c_final=public.business_can('cierreFinalCaja');c_sueldos=public.business_can('sueldosGestionar');
 for model in select * from business_internal.models where spec is null or spec ? table_name order by priority loop
  rows='[]';
  key_col=model.definition->'columns'->(model.definition->>'key')->>'column';
  if (spec is null or key_col is not null) and business_internal.model_readable(model.definition) and (model.table_name<>'liquidaciones_sueldo' or c_sueldos) then
   scope=case when model.table_name in('sucursales','stock_sucursal') then 'true'
    else business_internal.scope_sql(model.definition,'x.j',0,uid,p_active,p_all,p_branches,p_owner,is_prev) end;
   steps=' cross join lateral (select to_jsonb(t) as j) x';cur='x.j';n=0;
   if not c_costos then
    n=n+1;steps=steps||format(' cross join lateral (select business_internal.redact_costs(%s) as i) s%s',cur,n);cur=format('s%s.i',n);
    if model.table_name='productos' then
     n=n+1;steps=steps||format(' cross join lateral (select %1$s||jsonb_build_object(''precios_cantidad'',case when %2$s then (select business_internal.product_tiers(p) from public.productos p where p.codigo=%1$s->>''codigo'') else ''[]''::jsonb end) as i) s%3$s',cur,c_precios::text,n);cur=format('s%s.i',n);
     n=n+1;steps=steps||format(' cross join lateral (select %1$s||jsonb_build_object(''costo'',0,''precio_pos'',case when %2$s then (select business_internal.product_price(p,''pos'') from public.productos p where p.codigo=%1$s->>''codigo'') else 0 end,''precio_pedidos'',case when %2$s then (select business_internal.product_price(p,''pedidos'') from public.productos p where p.codigo=%1$s->>''codigo'') else 0 end) as i) s%3$s',cur,c_precios::text,n);cur=format('s%s.i',n);
    end if;
   end if;
   if not c_precios and not c_montos then n=n+1;steps=steps||format(' cross join lateral (select business_internal.redact_money(%s) as i) s%s',cur,n);cur=format('s%s.i',n);end if;
   if c_pos then n=n+1;steps=steps||format(' cross join lateral (select business_internal.pos_shipping_projection(%L,x.j,%s) as i) s%s',model.table_name,cur,n);cur=format('s%s.i',n);end if;
   if model.table_name in('cierres_caja','caja_movimientos') then n=n+1;steps=steps||format(' cross join lateral (select business_internal.cash_projection_flags(%L,x.j,%s,%s,%s,%s) as i) s%s',model.table_name,cur,c_final::text,c_montos::text,c_costos::text,n);cur=format('s%s.i',n);end if;
   sql=format('select coalesce(jsonb_agg(%s order by t.orden,t.created_at),''[]''::jsonb) from public.%I t%s where %s',cur,model.table_name,steps,scope);
   if spec is not null then
    select coalesce(array_agg(v),array[]::text[]) into ids from jsonb_array_elements_text(spec->model.table_name) v;
    sql=sql||format(' and t.%I::text=any($1)',key_col);
    execute sql into rows using ids;
   else execute sql into rows;end if;
  end if;
  /* Se acumula en arreglos y se arma el objeto UNA vez: concatenar jsonb en cada vuelta copiaba el acumulado (hasta varios MB) 58 veces. */
  keys=keys||model.table_name;vals=vals||rows;
 end loop;
 return coalesce((select jsonb_object_agg(k,v) from unnest(keys,vals) as u(k,v)),'{}'::jsonb);
end $$;

-- 5) load_rows (Fase 1) y load_business_data comparten la misma implementación.
create or replace function business_internal.load_rows(spec jsonb) returns jsonb
language sql stable security definer set search_path='' as $$ select business_internal.load_tables(spec) $$;

create or replace function public.load_business_data() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare profiles jsonb; version bigint; stamp timestamptz;
begin
 perform public.get_business_identity();
 if exists(select 1 from public.perfiles where id=(select auth.uid()) and rol_id='chofer') then return business_internal.driver_business_data();end if;
 select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('sucursales',(select coalesce(jsonb_agg(s.sucursal_id),'[]') from public.usuario_sucursales s where s.usuario_id=p.id))),'[]') into profiles from public.perfiles p where public.business_profile_visible(p.id);
 select revision,updated_at into version,stamp from public.business_revision where id;
 return jsonb_build_object('tables',business_internal.load_tables(null),'profiles',profiles,'sequences',jsonb_build_object('numeroSeq',(select coalesce(max(numero),0)+1 from public.ventas),'pvSeq',(select coalesce(max(numero),0)+1 from public.pedidos_venta),'numeroOCSeq',(select coalesce(max(numero),0)+1 from public.ordenes_compra),'intercambioSeq',(select coalesce(max(numero),0)+1 from public.intercambios_stock),'hojaSeq',(select coalesce(max(numero),0)+1 from public.hojas_reparto),'ordenTransporte',(select coalesce(max(numero),0)+1 from public.fletes)),'revision',version,'updated_at',stamp);
end $$;

revoke all on all functions in schema business_internal from public,anon,authenticated;
