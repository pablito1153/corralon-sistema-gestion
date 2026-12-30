-- P1 Fase 1: la sincronización incremental debe producir EXACTAMENTE el mismo estado que la carga completa,
-- respetar la seguridad por rol/sucursal y degradar a carga completa cuando no puede garantizarlo.
-- Correr solo contra una base descartable (scripts/test-security-sql.mjs); todo se revierte al final.
create or replace function pg_temp.key_of(t text) returns text language sql as $$
 select m.definition->'columns'->(m.definition->>'key')->>'column' from business_internal.models m where m.table_name=t
$$;
-- Aplica un delta {tables:{t:{rows,gone}}} sobre las tablas de una carga completa.
create or replace function pg_temp.apply_delta(base jsonb,delta jsonb) returns jsonb language plpgsql as $$
declare t record; k text; out jsonb=base; cur jsonb; ids text[];
begin
 for t in select key,value from jsonb_each(delta->'tables') loop
  k=pg_temp.key_of(t.key);
  select coalesce(array_agg(r->>k),array[]::text[])||coalesce((select array_agg(g) from jsonb_array_elements_text(t.value->'gone') g),array[]::text[]) into ids from jsonb_array_elements(t.value->'rows') r;
  select coalesce(jsonb_agg(r),'[]') into cur from jsonb_array_elements(out->t.key) r where r->>k<>all(ids);
  out=jsonb_set(out,array[t.key],cur||(t.value->'rows'));
 end loop;
 return out;
end $$;
create or replace function pg_temp.norm(tables jsonb) returns jsonb language sql as $$
 select jsonb_object_agg(key,(select coalesce(jsonb_agg(r order by r::text),'[]') from jsonb_array_elements(value) r)) from jsonb_each(tables)
$$;
create or replace function pg_temp.all_ids() returns jsonb language plpgsql as $$
declare m record; k text; ids jsonb; out jsonb='{}';
begin
 for m in select table_name,definition from business_internal.models loop
  k=m.definition->'columns'->(m.definition->>'key')->>'column';
  if k is null then continue;end if;
  execute format('select coalesce(jsonb_agg(%I::text),''[]'') from public.%I',k,m.table_name) into ids;
  out=out||jsonb_build_object(m.table_name,ids);
 end loop;
 return out;
end $$;

do $qa$
declare
  rev0 bigint; resp jsonb; a jsonb; b jsonb; d jsonb; role_n int; steps jsonb='[]'; result jsonb; spec jsonb; rows jsonb; t text; mismatched text='';
  cur bigint; rev_start bigint;
begin
  select revision into rev_start from public.business_revision where id;
  begin
    -- === 1) Equivalencia de proyecciones por rol: load_rows(todos los ids) == load_business_data ===
    spec=pg_temp.all_ids();
    for role_n in 1..5 loop
      perform qa.login(role_n);
      a=public.load_business_data()->'tables';
      rows=business_internal.load_rows(spec);
      mismatched='';
      for t in select table_name from business_internal.models where pg_temp.key_of(table_name) is not null loop
        if (select coalesce(jsonb_agg(r order by r::text),'[]') from jsonb_array_elements(a->t) r) is distinct from (select coalesce(jsonb_agg(r order by r::text),'[]') from jsonb_array_elements(rows->t) r) then mismatched=mismatched||t||' ';end if;
      end loop;
      if mismatched<>'' then raise exception 'load_rows difiere de load_business_data para el rol % en: %',role_n,mismatched;end if;
    end loop;
    steps=steps||jsonb_build_array('equivalencia_proyecciones_5_roles');

    -- === 2) Guardado con delta == snapshot completo (incluye cambios de disparadores y normalizaciones) ===
    perform qa.login(1);
    select revision into rev0 from public.business_revision where id;
    a=public.load_business_data()->'tables';
    resp=public.commit_business_operation('stock.adjust',jsonb_build_object(
      'stock_sucursal',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','["QA","qa"]','producto_codigo','QA','sucursal','qa','cantidad',105,'orden',0,'metadata','{}'::jsonb)),'delete','[]'::jsonb),
      'movimientos_stock',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','ms-qa-sync','tipo','ajuste','fecha',current_date,'hora','10:00','codigo','QA','sucursal','qa','cantidad',5,'costo_unit',0,'usuario','Owner QA','observacion','QA sync','orden',999,'metadata','{}'::jsonb)),'delete','[]'::jsonb)),
      rev0,gen_random_uuid(),'{"__delta":true}'::jsonb);
    if resp ? 'snapshot' or not resp ? 'delta' then raise exception 'el guardado con __delta debe devolver delta y no snapshot: %',(select array_agg(k) from jsonb_object_keys(resp) k);end if;
    d=resp->'delta';
    b=public.load_business_data()->'tables';
    if pg_temp.norm(pg_temp.apply_delta(a,d)) is distinct from pg_temp.norm(b) then raise exception 'base + delta difiere de la carga completa';end if;
    if (d->>'revision')::bigint<>rev0+1 then raise exception 'revisión del delta incorrecta';end if;
    if jsonb_array_length(d->'tables'->'movimientos_stock'->'rows')<>1 then raise exception 'el delta debe traer solo la fila nueva de movimientos_stock';end if;
    steps=steps||jsonb_build_array('delta_equivale_a_snapshot');

    -- === 3) Cliente viejo (sin __delta): sigue recibiendo el snapshot ===
    select revision into rev0 from public.business_revision where id;
    resp=public.commit_business_operation('stock.adjust',jsonb_build_object(
      'stock_sucursal',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','["QA","qa"]','producto_codigo','QA','sucursal','qa','cantidad',106,'orden',0,'metadata','{}'::jsonb)),'delete','[]'::jsonb),
      'movimientos_stock',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','ms-qa-sync2','tipo','ajuste','fecha',current_date,'hora','10:01','codigo','QA','sucursal','qa','cantidad',1,'costo_unit',0,'usuario','Owner QA','observacion','QA sync 2','orden',1000,'metadata','{}'::jsonb)),'delete','[]'::jsonb)),
      rev0,gen_random_uuid(),'{}'::jsonb);
    if not resp ? 'snapshot' or resp ? 'delta' then raise exception 'sin __delta debe devolver snapshot';end if;
    steps=steps||jsonb_build_array('cliente_viejo_recibe_snapshot');

    -- === 4) sync_changes: sin cambios, con cambios y degradaciones ===
    select revision into cur from public.business_revision where id;
    d=public.sync_changes(cur);
    if not (d->>'unchanged')::boolean or octet_length(d::text)>100 then raise exception 'sin cambios debe ser mínimo: %',d;end if;
    d=public.sync_changes(rev0);
    if not d ? 'tables' or (d->>'revision')::bigint<>cur then raise exception 'delta desde rev0 inválido';end if;
    if (public.sync_changes(cur+5)->>'full')::boolean is not true then raise exception 'since futuro debe pedir carga completa';end if;
    if (public.sync_changes(null)->>'full')::boolean is not true then raise exception 'since nulo debe pedir carga completa';end if;
    -- Una revisión subida sin recibo (mantenimiento por SQL) abre un hueco: carga completa.
    update public.business_revision set revision=revision+1 where id;
    if (public.sync_changes(cur)->>'full')::boolean is not true then raise exception 'un hueco de revisiones debe pedir carga completa';end if;
    steps=steps||jsonb_build_array('sync_changes_degradaciones');

    -- === 5) Seguridad: una cajera de la sucursal "qa" no recibe filas de otra sucursal ===
    perform qa.login(1);
    select revision into cur from public.business_revision where id;
    resp=public.commit_business_operation('stock.adjust',jsonb_build_object(
      'stock_sucursal',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','["QA","other"]','producto_codigo','QA','sucursal','other','cantidad',7,'orden',0,'metadata','{}'::jsonb)),'delete','[]'::jsonb),
      'movimientos_stock',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','ms-qa-other','tipo','ajuste','fecha',current_date,'hora','10:02','codigo','QA','sucursal','other','cantidad',7,'costo_unit',0,'usuario','Owner QA','observacion','otra sucursal','orden',1001,'metadata','{}'::jsonb)),'delete','[]'::jsonb)),
      cur,gen_random_uuid(),'{}'::jsonb);
    perform qa.login(2);
    d=public.sync_changes(cur);
    if exists(select 1 from jsonb_array_elements(d->'tables'->'movimientos_stock'->'rows') r where r->>'sucursal'='other') then raise exception 'la cajera recibió una fila de otra sucursal';end if;
    steps=steps||jsonb_build_array('seguridad_por_sucursal');

    result=jsonb_build_object('status','pass','steps',steps);
    raise exception using errcode='P0001',message='QA_EXPECTED_ROLLBACK';
  exception when others then
    if sqlstate<>'P0001' or sqlerrm<>'QA_EXPECTED_ROLLBACK' then result=jsonb_build_object('status','fail','code',sqlstate,'error',sqlerrm,'steps',steps);end if;
  end;
  result=result||jsonb_build_object('rolledBack',(select revision=rev_start from public.business_revision where id));
  if result->>'status'<>'pass' or (result->>'rolledBack')<>'true' then raise exception 'P1_SYNC_FAIL: %',result;end if;
  perform set_config('qa.p1_sync',result::text,false);
end $qa$;
select current_setting('qa.p1_sync')::jsonb as test_result;
