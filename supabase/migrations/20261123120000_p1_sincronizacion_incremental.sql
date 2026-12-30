-- P1 Fase 1 (23/11/2026): sincronización incremental.
-- ESTADO: verificada en una base local descartable; NO aplicada a producción (requiere autorización).
--
--  * business_internal.load_rows(spec)   filas puntuales con EXACTAMENTE las mismas proyecciones de seguridad que load_business_data
--                                        (copia del bucle; se prueba la equivalencia contra la función original, que NO se modifica).
--  * business_internal.sync_delta(since) qué cambió desde una revisión: se deduce del registro de auditoría ya existente
--                                        (cada escritura, incluso las de disparadores, queda con su solicitud_id) y de mutation_receipts.
--                                        Si hay un hueco (revisiones sin recibo, p. ej. mantenimiento por SQL), demasiados cambios,
--                                        rol chofer o tablas sin clave simple: devuelve {full:true} y el cliente hace la carga completa.
--  * public.sync_changes(since)          lo expone al cliente. Sin cambios devuelve ~60 bytes.
--  * commit_business_operation           si el cliente declara operation_context.__delta=true devuelve el delta (desde expected_revision)
--                                        en lugar del snapshot completo. Un cliente viejo, sin el indicador, sigue recibiendo el snapshot.
-- No cambia ninguna regla de escritura, permisos, ni el control de revisiones.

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

create or replace function business_internal.load_rows(spec jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare model record; item jsonb; original_item jsonb; output jsonb='{}'; rows jsonb; key_col text; ids text[];
begin
 perform public.get_business_identity();
 for model in select * from business_internal.models where spec ? table_name order by priority loop
  rows='[]';
  key_col=model.definition->'columns'->(model.definition->>'key')->>'column';
  select coalesce(array_agg(v),array[]::text[]) into ids from jsonb_array_elements_text(spec->model.table_name) v;
  if key_col is not null and business_internal.model_readable(model.definition) and (model.table_name<>'liquidaciones_sueldo' or public.business_can('sueldosGestionar')) then
   for item in execute format('select to_jsonb(t) from public.%I t where %I::text=any($1) order by orden,created_at',model.table_name,key_col) using ids loop
    if model.table_name not in('sucursales','stock_sucursal') and not business_internal.row_in_scope(model.definition,item) then continue; end if;
    original_item=item;
    if not public.business_can('verCostos') then
     item=business_internal.redact_costs(item);
     if model.table_name='productos' then item=item||jsonb_build_object('precios_cantidad',case when public.business_can('verPrecios') then (select business_internal.product_tiers(p) from public.productos p where p.codigo=item->>'codigo') else '[]'::jsonb end);end if;
     if model.table_name='productos' then
      item=item||jsonb_build_object('costo',0,'precio_pos',case when public.business_can('verPrecios') then (select business_internal.product_price(p,'pos') from public.productos p where p.codigo=item->>'codigo') else 0 end,'precio_pedidos',case when public.business_can('verPrecios') then (select business_internal.product_price(p,'pedidos') from public.productos p where p.codigo=item->>'codigo') else 0 end);
     end if;
    end if;
    if not public.business_can('verPrecios') and not public.business_can('verMontos') then item=business_internal.redact_money(item);end if;
    if public.business_can('module:pos') then item=business_internal.pos_shipping_projection(model.table_name,original_item,item);end if;
    item=business_internal.cash_projection(model.table_name,original_item,item);
    rows=rows||jsonb_build_array(item);
   end loop;
  end if;
  output=output||jsonb_build_object(model.table_name,rows);
 end loop;
 return output;
end $$;

create or replace function business_internal.sync_delta(since bigint) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare cur bigint; n bigint; total bigint; spec jsonb; rows jsonb; result jsonb='{}'; t record; key_col text; returned text[]; req uuid[];
begin
 perform public.get_business_identity();
 select revision into cur from public.business_revision where id;
 if since is null or since>cur then return jsonb_build_object('full',true,'revision',cur);end if;
 if since=cur then return jsonb_build_object('unchanged',true,'revision',cur);end if;
 if exists(select 1 from public.perfiles where id=(select auth.uid()) and rol_id='chofer') then return jsonb_build_object('full',true,'revision',cur);end if;
 select count(*),array_agg(request_id) into n,req from business_internal.mutation_receipts where revision>since and revision<=cur;
 if n<>cur-since then return jsonb_build_object('full',true,'revision',cur,'motivo','hueco');end if;
 select count(*) into total from (select distinct tabla,registro from public.auditoria where solicitud_id=any(req)) x;
 if total>3000 then return jsonb_build_object('full',true,'revision',cur,'motivo','volumen');end if;
 -- Una tabla sin clave simple (listas de texto) no se puede dirigir por id: carga completa.
 if exists(select 1 from (select distinct tabla from public.auditoria where solicitud_id=any(req)) a join business_internal.models m on m.table_name=a.tabla where m.definition->'columns'->(m.definition->>'key')->>'column' is null) then return jsonb_build_object('full',true,'revision',cur,'motivo','clave');end if;
 select coalesce(jsonb_object_agg(tabla,ids),'{}') into spec from (
  select a.tabla,jsonb_agg(distinct a.registro) ids from public.auditoria a join business_internal.models m on m.table_name=a.tabla where a.solicitud_id=any(req) group by a.tabla) s;
 rows=business_internal.load_rows(spec);
 for t in select key tabla,value ids from jsonb_each(spec) loop
  select m.definition->'columns'->(m.definition->>'key')->>'column' into key_col from business_internal.models m where m.table_name=t.tabla;
  select coalesce(array_agg(r->>key_col),array[]::text[]) into returned from jsonb_array_elements(rows->t.tabla) r;
  result=result||jsonb_build_object(t.tabla,jsonb_build_object('rows',rows->t.tabla,'gone',(select coalesce(jsonb_agg(i),'[]') from jsonb_array_elements_text(t.ids) i where i<>all(returned))));
 end loop;
 return jsonb_build_object('revision',cur,'since',since,'tables',result,
  'profiles',(select coalesce(jsonb_agg(to_jsonb(p)||jsonb_build_object('sucursales',(select coalesce(jsonb_agg(s.sucursal_id),'[]') from public.usuario_sucursales s where s.usuario_id=p.id))),'[]') from public.perfiles p where public.business_profile_visible(p.id)),
  'sequences',jsonb_build_object('numeroSeq',(select coalesce(max(numero),0)+1 from public.ventas),'pvSeq',(select coalesce(max(numero),0)+1 from public.pedidos_venta),'numeroOCSeq',(select coalesce(max(numero),0)+1 from public.ordenes_compra),'intercambioSeq',(select coalesce(max(numero),0)+1 from public.intercambios_stock),'hojaSeq',(select coalesce(max(numero),0)+1 from public.hojas_reparto),'ordenTransporte',(select coalesce(max(numero),0)+1 from public.fletes)));
end $$;

create or replace function public.sync_changes(since bigint) returns jsonb
language sql stable security definer set search_path='' as $$ select business_internal.sync_delta(since) $$;
revoke all on function public.sync_changes(bigint) from public,anon;
grant execute on function public.sync_changes(bigint) to authenticated;

-- Respuesta del guardado: delta si el cliente lo pidió y es posible; si no, snapshot completo (comportamiento actual).
create or replace function business_internal.commit_reply(reply jsonb,expected_revision bigint,operation_context jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare delta jsonb;
begin
 if coalesce(operation_context->>'__delta','')='true' then
  delta=business_internal.sync_delta(expected_revision);
  if not coalesce((delta->>'full')::boolean,false) then return reply||jsonb_build_object('delta',delta);end if;
 end if;
 return reply||jsonb_build_object('snapshot',public.load_business_data());
end $$;

select pg_temp.patch_function('public.commit_business_operation(text,jsonb,bigint,uuid,jsonb)',array[
 $a$return receipt.response||jsonb_build_object('snapshot',public.load_business_data());$a$,
 $b$return business_internal.commit_reply(receipt.response,expected_revision,operation_context);$b$,
 $a$return response_value||jsonb_build_object('snapshot',public.load_business_data());$a$,
 $b$return business_internal.commit_reply(response_value,expected_revision,operation_context);$b$]);

revoke all on all functions in schema business_internal from public,anon,authenticated;
