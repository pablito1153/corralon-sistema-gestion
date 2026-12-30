-- 23/12/2026 · Avisos del Dueño a los empleados. Corre SOLO contra una base descartable; todo se revierte.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
insert into auth.users(id,email) values('00000000-0000-0000-0000-000000000011','ana@qa.invalid'),('00000000-0000-0000-0000-000000000012','beto@qa.invalid'),('00000000-0000-0000-0000-000000000013','chofer@qa.invalid'),('00000000-0000-0000-0000-000000000014','lec@qa.invalid') on conflict do nothing;
insert into public.empleados(id,nombre,puesto,sucursal,activo) values('ch-av','Chofer QA','Chofer','qa',true);
insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo,chofer_id) values
 ('00000000-0000-0000-0000-000000000011','Ana QA','ana@qa.invalid','vendedor_pos',true,true,null),('00000000-0000-0000-0000-000000000012','Beto QA','beto@qa.invalid','vendedor_pos',true,true,null),
 ('00000000-0000-0000-0000-000000000013','Chofer QA','chofer@qa.invalid','chofer',true,true,'ch-av'),('00000000-0000-0000-0000-000000000014','Lectura QA','lec@qa.invalid','dueno_lectura',true,true,null);
insert into public.usuario_sucursales(usuario_id,sucursal_id) select id,'qa' from public.perfiles where id::text like '%-00000000001_' on conflict do nothing;
create or replace function pg_temp.guarda(quien int,fila jsonb,borra jsonb default '[]') returns void language plpgsql as $$
declare rev bigint;
begin select revision into rev from public.business_revision;perform pg_temp.login(quien);set local role authenticated;
 perform public.commit_business_operation('data.edit',jsonb_build_object('notificaciones',jsonb_build_object('upsert',case when fila is null then '[]'::jsonb else jsonb_build_array(fila) end,'delete',borra)),rev,gen_random_uuid(),'{}');reset role;end$$;
create or replace function pg_temp.ve(quien int) returns text language plpgsql as $$
declare r text;begin perform pg_temp.login(quien);set local role authenticated;select coalesce(string_agg(n->>'id',',' order by n->>'id'),'') into r from jsonb_array_elements(public.load_business_data()->'tables'->'notificaciones') n where n->>'id' like 'av-%';reset role;return r;end$$;
create or replace function pg_temp.niega(quien int,fila jsonb,borra jsonb,que text) returns void language plpgsql as $$
begin begin perform pg_temp.guarda(quien,fila,borra);exception when insufficient_privilege or invalid_parameter_value then reset role;return;end;raise exception '[%] se aceptó',que;end$$;
create or replace function pg_temp.fila(aviso text) returns jsonb language sql as $$select to_jsonb(n)-array['created_at','updated_at','created_by','updated_by','row_revision'] from public.notificaciones n where id=aviso$$;
do $t$
declare todos jsonb='{"id":"av-1","fecha":"2026-12-23","hora":"10:00","texto":"Mañana abrimos a las 9","modulo":"inicio","leido_por":["00000000-0000-0000-0000-000000000011"],"metadata":{"tipo":"aviso_dueno","para":null,"autor":"Falso"}}';
 ana jsonb;f jsonb;
begin
 ana=todos||'{"id":"av-2","texto":"Solo para Ana","leido_por":[],"metadata":{"tipo":"aviso_dueno","para":["00000000-0000-0000-0000-000000000011"]}}';
 perform pg_temp.guarda(1,todos);perform pg_temp.guarda(1,ana);
 f=pg_temp.fila('av-1');
 if f->'leido_por'<>'[]'::jsonb or f->'metadata'->>'autor'='Falso' or f->'metadata'->>'autorId'<>'00000000-0000-0000-0000-000000000001' then raise exception '[autor] %',f;end if;
 if pg_temp.ve(1)<>'av-1,av-2' or pg_temp.ve(14)<>'av-1,av-2' or pg_temp.ve(11)<>'av-1,av-2' then raise exception '[ven los dos] % % %',pg_temp.ve(1),pg_temp.ve(14),pg_temp.ve(11);end if;
 if pg_temp.ve(12)<>'av-1' or pg_temp.ve(13)<>'av-1' then raise exception '[solo el general] % %',pg_temp.ve(12),pg_temp.ve(13);end if;
 -- Marcar leído: cada uno lo suyo, también el chofer.
 perform pg_temp.guarda(12,pg_temp.fila('av-1')||'{"leido_por":["00000000-0000-0000-0000-000000000012"]}');
 perform pg_temp.guarda(13,pg_temp.fila('av-1')||'{"leido_por":["00000000-0000-0000-0000-000000000012","00000000-0000-0000-0000-000000000013"]}');
 if jsonb_array_length(pg_temp.fila('av-1')->'leido_por')<>2 then raise exception '[leído]';end if;
 perform pg_temp.niega(12,pg_temp.fila('av-1')||'{"leido_por":["00000000-0000-0000-0000-000000000012","00000000-0000-0000-0000-000000000013","00000000-0000-0000-0000-000000000011"]}','[]','leer por otra persona');
 perform pg_temp.niega(12,pg_temp.fila('av-1')||'{"texto":"Cambiado"}','[]','cambiar el texto');
 perform pg_temp.niega(12,pg_temp.fila('av-2')||'{"leido_por":["00000000-0000-0000-0000-000000000012"]}','[]','marcar un aviso ajeno');
 -- Escribir y quitar: solo el Dueño.
 perform pg_temp.niega(11,todos||'{"id":"av-3"}','[]','vendedor escribe');
 perform pg_temp.niega(14,todos||'{"id":"av-3"}','[]','solo lectura escribe');
 perform pg_temp.niega(13,todos||'{"id":"av-3"}','[]','chofer escribe');
 perform pg_temp.niega(1,todos||'{"id":"av-3","texto":"  "}','[]','aviso vacío');
 perform pg_temp.niega(11,null,'["av-1"]','vendedor quita');
 perform pg_temp.guarda(1,null,'["av-1"]');
 if pg_temp.ve(12)<>'' then raise exception '[quitado]';end if;
end $t$;
rollback;
select 'avisos-del-dueno: OK' resultado;
