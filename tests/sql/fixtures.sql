
-- Fictional fixtures, loaded BEFORE hardening. Historical fixtures are not changed by new migrations.
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-000000000001','owner@qa.invalid'),
 ('00000000-0000-0000-0000-000000000002','cash@qa.invalid'),
 ('00000000-0000-0000-0000-000000000003','seller@qa.invalid'),
 ('00000000-0000-0000-0000-000000000004','dispatch@qa.invalid'),
 ('00000000-0000-0000-0000-000000000005','custom@qa.invalid');
insert into public.sucursales(id,nombre,activa) values('qa','Sucursal ficticia',true),('other','Otra sucursal ficticia',true);
insert into public.roles(id,nombre,modulos,acciones) values('qa_custom','Rol personalizado QA',array['personal','caja','cajadiaria'],array['asistenciaRegistrar','cajaPos']);
insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values
 ('00000000-0000-0000-0000-000000000001','Owner QA','owner@qa.invalid','dueno',true,true),
 ('00000000-0000-0000-0000-000000000002','Cash QA','cash@qa.invalid','administrativo',false,true),
 ('00000000-0000-0000-0000-000000000003','Seller QA','seller@qa.invalid','vendedor_pos',false,true),
 ('00000000-0000-0000-0000-000000000004','Dispatch QA','dispatch@qa.invalid','despacho',false,true),
 ('00000000-0000-0000-0000-000000000005','Custom QA','custom@qa.invalid','qa_custom',false,true);
insert into public.usuario_sucursales select id,'qa' from public.perfiles where email like '%@qa.invalid' and not todas_sucursales;
insert into public.clientes(id,nombre,limite_credito) values('qa','Cliente ficticio',0);
insert into public.categorias(nombre) values('QA');
insert into public.unidades(nombre) values('Unidad QA');
insert into public.productos(codigo,nombre,categoria,unidad,costo,estado,por_encargo,metadata) values('QA','Artículo ficticio','QA','Unidad QA',100,'activo',false,'{"ivaPct":21}');
insert into public.stock_sucursal(id,producto_codigo,sucursal,cantidad) values('["QA","qa"]','QA','qa',100);
insert into public.empleados(id,nombre,puesto,sucursal,activo) values('qa','Empleado ficticio','Operario','qa',true);
insert into public.ventas(numero,cliente_id,sucursal,vendedor_id,estado,modalidad,subtotal,total,descuento_pct,fecha,entrega)
 values(9001,'qa','qa','00000000-0000-0000-0000-000000000003','pagado','retiro',100,100,0,current_date,'{"tipo":"retiro"}');
insert into public.venta_items(id,venta_numero,codigo,nombre,cantidad,precio,costo,es_combo,componentes) values('["9001",0]',9001,'QA','Artículo ficticio',1,100,100,false,'[]');
insert into public.movimientos_caja(id,tipo,canal,sucursal,medio_pago,monto,fecha,acreditacion,pedido_numero,pedido_venta_numero)
 values('qa-transfer','venta','pos','qa','Transferencia',100,current_date,'pendiente',9001,null);
insert into public.cierres_caja(id,canal,sucursal,estado,fecha,contado,esperado,diferencia,monto_inicial,fondo_siguiente,metadata)
 values('qa-close','pos','qa','pendiente_control',current_date,100,100,0,0,0,'{"detalleCierre":{"version":1}}');
insert into public.asistencias(id,empleado_id,fecha,turno,ingreso,salida) values('qa-attendance','qa',current_date-1,'mañana','','');
create schema qa;
create function qa.login(id integer) returns void language plpgsql as $$begin perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-'||lpad(id::text,12,'0'),true);end$$;
create function qa.change(model_table text,record_id text,patch jsonb) returns jsonb language plpgsql as $$
declare key_col text;r jsonb;
begin
 select definition->'columns'->(definition->>'key')->>'column' into key_col from business_internal.models where table_name=model_table;
 execute format('select to_jsonb(t) from public.%I t where %I::text=$1',model_table,key_col) into r using record_id;
 return jsonb_build_object(model_table,jsonb_build_object('upsert',jsonb_build_array(coalesce(r,jsonb_build_object(key_col,record_id))||patch),'delete','[]'::jsonb));
end$$;
create function qa.legacy(model_table text,record_id text,patch jsonb) returns jsonb language sql as $$
 select public.commit_business_changes(qa.change(model_table,record_id,patch),(select revision from public.business_revision where id),gen_random_uuid())
$$;
create function qa.op(operation text,model_table text,record_id text,patch jsonb,context jsonb default '{}') returns jsonb language plpgsql as $$begin
 return public.commit_business_operation(operation,qa.change(model_table,record_id,patch),(select revision from public.business_revision where id),gen_random_uuid(),context);end
$$;
create function qa.assert_denied(statement text,description text) returns void language plpgsql as $$
begin
 begin execute statement;exception when sqlstate '42501' or sqlstate '22023' then raise notice 'PASS rejected: %',description;return;end;
 raise exception 'FAIL operation accepted: %',description;
end$$;
