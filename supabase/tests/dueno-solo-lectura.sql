-- 23/12/2026 · Rol «Dueño (solo lectura)». Corre SOLO contra una base descartable; todo se revierte.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
insert into auth.users(id,email) values('00000000-0000-0000-0000-000000000006','admgen@qa.invalid'),('00000000-0000-0000-0000-000000000008','lectura@qa.invalid') on conflict do nothing;
insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values('00000000-0000-0000-0000-000000000006','Admin general QA','admgen@qa.invalid','admin_general',true,true),('00000000-0000-0000-0000-000000000008','Lectura QA','lectura@qa.invalid','dueno_lectura',true,true);
create or replace function pg_temp.up(rows jsonb) returns jsonb language sql as $$select jsonb_build_object('upsert',rows,'delete','[]'::jsonb)$$;
create or replace function pg_temp.fila(tabla text,campo text,valor text,cambio jsonb) returns jsonb language plpgsql as $$
declare j jsonb;begin execute format('select to_jsonb(t) from public.%I t where %I::text=$1',tabla,campo) into j using valor;if j is null then raise exception 'sin fila % %',tabla,valor;end if;return jsonb_build_object(tabla,pg_temp.up(jsonb_build_array(j||cambio)));end$$;
create or replace function pg_temp.ticket(sale bigint,cant numeric) returns jsonb language sql as $$
 select jsonb_build_object('ventas',pg_temp.up(jsonb_build_array(jsonb_build_object('numero',sale,'cliente_id','lc','sucursal','qa','vendedor','QA','estado','esperando_cobro','condicion','contado','modalidad','retiro','subtotal',(select business_internal.product_price(p,'pos')*cant from public.productos p where codigo='QA'),'total',(select business_internal.product_price(p,'pos')*cant from public.productos p where codigo='QA'),'descuento',0,'descuento_pct',0,'fecha',current_date,'hora','10:00','entrega','{"tipo":"retiro"}'::jsonb))),
  'venta_items',pg_temp.up(jsonb_build_array(jsonb_build_object('id',format('[%s,0]',sale),'venta_numero',sale,'orden',0,'codigo','QA','nombre','Artículo ficticio','cantidad',cant,'precio',(select business_internal.product_price(p,'pos') from public.productos p where codigo='QA'),'costo',(select costo from public.productos where codigo='QA'),'es_combo',false,'componentes','[]'::jsonb,'metadata','{"ventaStock":true}'::jsonb))))$$;
create or replace function pg_temp.niega(sentencia text,que text) returns void language plpgsql as $$
begin
 begin execute 'set local role authenticated';execute sentencia;exception when insufficient_privilege then execute 'reset role';return;end;
 execute 'reset role';raise exception '[%] se aceptó',que;
end$$;
do $t$
declare dueno jsonb;lee jsonb;t text;n int;id jsonb;op text;ops int=0;
begin
 perform pg_temp.logout();
 insert into public.clientes(id,nombre,limite_credito) values('lc','Cliente lectura',1000);
 insert into public.proveedores(id,nombre) values('pv-lec','Proveedor lectura');
 update public.stock_sucursal set cantidad=10 where producto_codigo='QA' and sucursal='qa';
 perform pg_temp.seed_cc('lc',1000000,980001,100);
 insert into public.adelantos_sueldo(id,empleado_id,monto,fecha) select 'ad-lec',e.id,10,current_date from public.empleados e limit 1;

 -- Lee lo mismo que el Dueño, tabla por tabla.
 perform pg_temp.login(1);set local role authenticated;dueno=public.load_business_data();
 perform pg_temp.login(8);lee=public.load_business_data();id=public.get_business_identity();reset role;
 for t in select jsonb_object_keys(dueno->'tables') loop
  if dueno->'tables'->t is distinct from lee->'tables'->t then raise exception '[lectura] % distinta',t;end if;
 end loop;
 if jsonb_array_length(dueno->'profiles')<>jsonb_array_length(lee->'profiles') then raise exception '[lectura] usuarios';end if;
 if id->>'role'<>'staff' or id->>'roleId'<>'dueno_lectura' or id->'actions' ?| array['gestionarUsuarios','gestionarConfig','editarListas','articulosGestionar','cajaPos'] then raise exception '[identidad] %',id;end if;
 set local role authenticated;
 if not (public.profit_sharing_load()->>'dueno')::boolean then raise exception '[reparto]';end if;
 if not public.business_audit_read_allowed('socios',null,'{}') or not public.business_audit_read_allowed('configuracion_empresa',null,'{}') then raise exception '[auditoría]';end if;
 reset role;

 -- Vende: ticket, cancelación del propio, presupuesto con cliente nuevo.
 perform pg_temp.expect_ok(8,'sale.prepare',pg_temp.ticket(980010,2),'{}','ticket propio');
 if (select vendedor_id from public.ventas where numero=980010)<>'00000000-0000-0000-0000-000000000008' then raise exception '[vendedor]';end if;
 perform pg_temp.expect_ok(8,'sale.cancel',pg_temp.fila('ventas','numero','980010','{"estado":"cancelado"}'),'{}','cancela el propio');
 perform pg_temp.expect_ok(8,'data.edit','{"clientes":{"upsert":[{"id":"lc2","nombre":"Cliente nuevo","limite_credito":999999}],"delete":[]}}','{}','cliente nuevo');
 if (select limite_credito from public.clientes where clientes.id='lc2')<>0 then raise exception '[límite de cuenta corriente]';end if;

 -- No toca lo ajeno ni lo que ya existe.
 perform pg_temp.expect_denied(8,'sale.cancel',pg_temp.fila('ventas','numero','980001','{"estado":"cancelado"}'),'{}','42501','%que preparaste vos%','venta ajena');
 perform pg_temp.expect_denied(8,'data.edit',pg_temp.fila('clientes','id','lc','{"nombre":"Otro"}'),'{}','42501','%solo lectura%','cliente existente');
 perform pg_temp.expect_denied(8,'data.edit','{"clientes":{"upsert":[],"delete":["lc2"]}}','{}','42501','%solo lectura%','borrar cliente');
 perform pg_temp.expect_denied(8,'data.edit',pg_temp.fila('proveedores','id','pv-lec','{"nombre":"Otro"}'),'{}','42501','%solo lectura%','proveedor');
 perform pg_temp.expect_denied(8,'data.edit',pg_temp.fila('productos','codigo','QA','{"costo":1}'),'{}','42501','%solo lectura%','artículo');
 perform pg_temp.expect_denied(8,'data.edit',pg_temp.fila('roles','id','vendedor_pos','{"nombre":"x"}'),'{}','42501','%solo lectura%','roles');
 perform pg_temp.expect_denied(8,'data.edit',pg_temp.fila('configuracion_empresa','id',(select min(c.id::text) from public.configuracion_empresa c),'{"empresa":"x"}'),'{}','42501','%solo lectura%','configuración');
 -- Cada operación conocida, salvo las de venta, se rechaza aunque no traiga cambios.
 for op in select distinct m[1] from regexp_matches(pg_get_functiondef('business_internal.authorize_operation(text)'::regprocedure),'when ''([a-z_.]+)'' then array','g') m loop
  if op in('data.edit','sale.prepare','sale.quote','sale.cancel','order.prepare') then continue;end if;ops=ops+1;
  perform pg_temp.expect_denied(8,op,'{}','{}','42501','%','operación '||op);
 end loop;
 if ops<30 then raise exception '[operaciones] solo %',ops;end if;

 -- Las demás puertas de entrada.
 perform pg_temp.login(8);
 perform pg_temp.niega($q$select public.profit_sharing_save('socio.guardar','{"id":"s1","nombre":"Ana","porcentaje":60}')$q$,'reparto');
 perform pg_temp.niega($q$select public.business_view_user_password('00000000-0000-0000-0000-000000000003')$q$,'contraseñas');
 perform pg_temp.niega($q$select public.business_archive_user('00000000-0000-0000-0000-000000000003','motivo de prueba',true)$q$,'archivar usuario');
 perform pg_temp.niega($q$select public.commit_product_code_change('{}',0,gen_random_uuid(),'QA','QA2')$q$,'cambio de código');
 perform pg_temp.niega($q$update public.clientes set nombre='x'$q$,'tabla directa');
 perform pg_temp.logout();
 begin perform public.save_business_user('00000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-000000000003','x@qa.invalid','X','vendedor_pos',true,'{}',true,0,0);raise exception 'se aceptó';exception when insufficient_privilege then null;end;

 -- Solo el Dueño da este perfil, lo cambia o lo archiva; los permisos del rol no se tocan.
 begin perform public.save_business_user('00000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000008','lectura@qa.invalid','Lectura QA','dueno_lectura',true,'{}',true,0,0);raise exception 'se aceptó';exception when insufficient_privilege then null;end;
 perform public.save_business_user('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000008','lectura@qa.invalid','Lectura QA','dueno_lectura',true,'{}',true,0,0);
 perform pg_temp.login(6);perform pg_temp.niega($q$select public.business_archive_user('00000000-0000-0000-0000-000000000008','motivo de prueba',true)$q$,'archivar al de lectura');perform pg_temp.logout();
 perform pg_temp.expect_denied(6,'data.edit',pg_temp.fila('roles','id','dueno_lectura','{"acciones":["gestionarConfig"]}'),'{}','42501','%no se modifica%','ampliar el rol');
 perform pg_temp.expect_denied(1,'data.edit','{"roles":{"upsert":[],"delete":["dueno_lectura"]}}','{}','42501','%no se modifica%','borrar el rol');
end$t$;
rollback;
select 'dueno-solo-lectura: OK' resultado;
