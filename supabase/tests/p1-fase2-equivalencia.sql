-- P1 Fase 2: la carga por conjuntos debe devolver EXACTAMENTE lo mismo que la implementación fila por fila (v1),
-- para todos los roles y alcances, y lo mismo que load_rows (sync_changes). Todo se revierte al final.
create or replace function pg_temp.norm_tables(tables jsonb) returns jsonb language sql as $$
 select coalesce(jsonb_object_agg(key,(select coalesce(jsonb_agg(r order by r::text),'[]') from jsonb_array_elements(value) r)),'{}') from jsonb_each(tables)
$$;
create or replace function pg_temp.all_ids() returns jsonb language plpgsql as $$
declare m record; k text; ids jsonb; out jsonb='{}';
begin
 for m in select table_name,definition from business_internal.models loop
  k=m.definition->'columns'->(m.definition->>'key')->>'column'; if k is null then continue;end if;
  execute format('select coalesce(jsonb_agg(%I::text),''[]'') from public.%I',k,m.table_name) into ids;
  out=out||jsonb_build_object(m.table_name,ids);
 end loop;
 return out;
end $$;
-- Devuelve '' si es idéntico; si no, la lista de diferencias.
create or replace function pg_temp.diff_for(uid text) returns text language plpgsql as $$
declare a jsonb; b jsonb; rows jsonb; t text; bad text='';
begin
 perform set_config('request.jwt.claim.sub',uid,true);
 a=business_internal.load_business_data_v1(); b=public.load_business_data();
 for t in select key from jsonb_each(a->'tables') loop
  if pg_temp.norm_tables(jsonb_build_object(t,a->'tables'->t)) is distinct from pg_temp.norm_tables(jsonb_build_object(t,b->'tables'->t)) then bad=bad||t||' ';end if;
 end loop;
 if (select array_agg(k order by k) from jsonb_object_keys(a->'tables') k) is distinct from (select array_agg(k order by k) from jsonb_object_keys(b->'tables') k) then bad=bad||'[tablas distintas] ';end if;
 if a->'profiles' is distinct from b->'profiles' then bad=bad||'profiles ';end if;
 if a->'sequences' is distinct from b->'sequences' or a->'revision' is distinct from b->'revision' or a->'updated_at' is distinct from b->'updated_at' then bad=bad||'sequences/revision ';end if;
 if (select array_agg(k order by k) from jsonb_object_keys(a) k) is distinct from (select array_agg(k order by k) from jsonb_object_keys(b) k) then bad=bad||'[claves de nivel superior] ';end if;
 -- load_rows (sync_changes) con todos los ids debe ser igual a la carga completa
 rows=business_internal.load_rows(pg_temp.all_ids());
 for t in select key from jsonb_each(rows) loop
  if pg_temp.norm_tables(jsonb_build_object(t,rows->t)) is distinct from pg_temp.norm_tables(jsonb_build_object(t,b->'tables'->t)) then bad=bad||'load_rows:'||t||' ';end if;
 end loop;
 return bad;
end $$;

do $qa$
declare u uuid; roles_ok text[]=array[]::text[]; bad text; n_rows int; total_cells int=0; steps jsonb='[]'; result jsonb; rev_start bigint;
begin
 select revision into rev_start from public.business_revision where id;
 begin
  perform set_config('request.jwt.claim.sub','',true);
  -- Usuarios adicionales: preventista, administrador general, inactivo y sin sucursales.
  insert into auth.users(id,email) values('00000000-0000-0000-0000-000000000006','prev@qa.invalid'),('00000000-0000-0000-0000-000000000007','admin@qa.invalid'),('00000000-0000-0000-0000-000000000008','inactivo@qa.invalid'),('00000000-0000-0000-0000-000000000009','sinsuc@qa.invalid');
  insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values
   ('00000000-0000-0000-0000-000000000006','Preventista QA','prev@qa.invalid','preventista',false,true),
   ('00000000-0000-0000-0000-000000000007','Admin QA','admin@qa.invalid','admin_general',true,true),
   ('00000000-0000-0000-0000-000000000008','Inactivo QA','inactivo@qa.invalid','administrativo',false,false),
   ('00000000-0000-0000-0000-000000000009','Sin sucursal QA','sinsuc@qa.invalid','administrativo',false,true);
  insert into public.usuario_sucursales values('00000000-0000-0000-0000-000000000006','qa'),('00000000-0000-0000-0000-000000000008','qa');
  -- Datos con relaciones padre/hijo, vendedores, dos sucursales, empleados y cajas para ejercitar cada rama del alcance.
  insert into public.ventas(numero,cliente_id,sucursal,vendedor_id,estado,modalidad,subtotal,total,descuento_pct,fecha,entrega) values
   (9002,'qa','other','00000000-0000-0000-0000-000000000003','pagado','retiro',200,200,0,current_date,'{"tipo":"retiro","costoEnvio":55}'),
   (9003,'qa','qa','00000000-0000-0000-0000-000000000006','pagado','retiro',300,300,0,current_date,'{"tipo":"retiro","precioKm":9}'),
   (9004,'qa','qa','00000000-0000-0000-0000-000000000003','pendiente_pago','retiro',50,50,0,current_date,'{"tipo":"retiro"}');
  insert into public.venta_items(id,venta_numero,codigo,nombre,cantidad,precio,costo,es_combo,componentes) values
   ('["9002",0]',9002,'QA','Artículo ficticio',2,100,100,false,'[]'),('["9003",0]',9003,'QA','Artículo ficticio',3,100,100,false,'[]'),('["9004",0]',9004,'QA','Artículo ficticio',1,50,50,false,'[]'),
   ('["9999",0]',9999,'QA','Hijo sin padre',1,1,1,false,'[]');
  insert into public.movimientos_caja(id,tipo,canal,sucursal,medio_pago,monto,fecha,acreditacion,pedido_numero,pedido_venta_numero) values
   ('qa-mc-qa','venta','pos','qa','Efectivo',300,current_date,'acreditada',9003,null),('qa-mc-other','venta','pos','other','Efectivo',200,current_date,'acreditada',9002,null),('qa-mc-sin','venta','pos','','Efectivo',10,current_date,'acreditada',null,null);
  insert into public.empleados(id,nombre,puesto,sucursal,activo) values('qa-otro','Empleado otra sucursal','Operario','other',true),('qa-sinsuc','Empleado sin sucursal','Operario',null,true);
  insert into public.adelantos_sueldo(id,empleado_id,fecha,monto,observacion,usuario,metadata) values('ad-qa','qa',current_date,100,'qa','x','{}'),('ad-otro','qa-otro',current_date,200,'otro','x','{}'),('ad-sin','qa-sinsuc',current_date,300,'sin','x','{}'),('ad-huerfano','no-existe',current_date,400,'huérfano','x','{}');
  insert into public.cierres_caja(id,canal,sucursal,estado,fecha,contado,esperado,diferencia,monto_inicial,fondo_siguiente,metadata) values('qa-close-other','pos','other','pendiente_control',current_date,100,100,0,0,0,'{"detalleCierre":{"version":1},"otrosMedios":{"x":1}}');
  insert into public.productos(codigo,nombre,categoria,unidad,costo,estado,por_encargo,metadata) values('QA2','Otro artículo','QA','Unidad QA',250,'activo',false,'{"ivaPct":21}');
  insert into public.stock_sucursal(id,producto_codigo,sucursal,cantidad) values('["QA2","qa"]','QA2','qa',5),('["QA2","other"]','QA2','other',9);

  -- Comparación para cada identidad (dueño, caja, POS, despacho, rol personalizado, preventista, admin general, inactivo, sin sucursales)
  for u in select id from public.perfiles where email like '%@qa.invalid' and activo order by id loop
   bad=pg_temp.diff_for(u::text);
   if bad<>'' then raise exception 'DIFERENCIA para el perfil % (%): %',u,(select rol_id from public.perfiles where id=u),bad;end if;
   perform set_config('request.jwt.claim.sub',u::text,true);
   select sum(jsonb_array_length(v)) into n_rows from jsonb_each(public.load_business_data()->'tables') t(k,v);
   total_cells=total_cells+n_rows;
   roles_ok=roles_ok||((select rol_id from public.perfiles where id=u)||':'||n_rows);
  end loop;
  steps=steps||jsonb_build_array(jsonb_build_object('equivalencia_exacta_perfiles',roles_ok));

  -- Seguridad explícita (independiente de v1): la cajera de "qa" NO ve nada de "other"; el preventista solo ve sus ventas.
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  if exists(select 1 from jsonb_array_elements(public.load_business_data()->'tables'->'ventas') v where v->>'sucursal'='other')
     or exists(select 1 from jsonb_array_elements(public.load_business_data()->'tables'->'venta_items') v where v->>'venta_numero'='9002')
     or exists(select 1 from jsonb_array_elements(public.load_business_data()->'tables'->'movimientos_caja') v where v->>'sucursal'='other')
     or exists(select 1 from jsonb_array_elements(public.load_business_data()->'tables'->'adelantos_sueldo') v where v->>'id'='ad-otro') then raise exception 'la cajera recibió datos de otra sucursal';end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000006',true);
  if exists(select 1 from jsonb_array_elements(public.load_business_data()->'tables'->'ventas') v where v->>'vendedor_id'<>'00000000-0000-0000-0000-000000000006')
     or exists(select 1 from jsonb_array_elements(public.load_business_data()->'tables'->'movimientos_caja') v where v->>'id'<>'qa-mc-qa') then raise exception 'el preventista recibió ventas o cobros ajenos';end if;
  steps=steps||jsonb_build_array('seguridad_explicita');
  result=jsonb_build_object('status','pass','steps',steps);
  raise exception using errcode='P0001',message='QA_EXPECTED_ROLLBACK';
 exception when others then
  if sqlstate<>'P0001' or sqlerrm<>'QA_EXPECTED_ROLLBACK' then result=jsonb_build_object('status','fail','code',sqlstate,'error',sqlerrm,'steps',steps);end if;
 end;
 result=result||jsonb_build_object('rolledBack',(select revision=rev_start from public.business_revision where id));
 if result->>'status'<>'pass' or (result->>'rolledBack')<>'true' then raise exception 'P1_FASE2_FAIL: %',result;end if;
 perform set_config('qa.p1f2',result::text,false);
end $qa$;
select current_setting('qa.p1f2')::jsonb as test_result;
