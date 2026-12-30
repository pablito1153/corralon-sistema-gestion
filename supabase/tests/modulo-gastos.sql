-- 29/12/2026 · Módulo Gastos (20261230023225_modulo_gastos.sql). Corre SOLO contra una base descartable; todo se revierte al final.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
insert into auth.users(id,email) values('00000000-0000-0000-0000-000000000006','admgen@qa.invalid') on conflict do nothing;
insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values('00000000-0000-0000-0000-000000000006','Admin general QA','admgen@qa.invalid','admin_general',true,true);
insert into public.cajas(id,canal,sucursal,abierta,monto_inicial) values('["pos","qa"]','pos','qa',true,0) on conflict(id) do update set abierta=true;
insert into public.proveedores(id,nombre) values('pvg','Proveedor QA');
insert into public.empleados(id,nombre,sucursal) values('emg','Juan QA','qa');
insert into public.ordenes_compra(id,numero,proveedor_id,sucursal,fecha,estado,pago) values('ocg',9901,'pvg','qa',current_date,'enviada','{"flete":500}'),('ocx',9902,'pvg','qa',current_date,'cancelada','{"flete":500}');
insert into public.movimientos_proveedor(id,proveedor_id,tipo,fecha,comprobante,neto,iva,total) values('facg','pvg','factura',current_date,'F-1',10000,0,10000);

create or replace function pg_temp.manual(k text,cat text,monto numeric,meta jsonb,tipo text default 'egreso') returns jsonb language sql as $$
 select jsonb_build_object('movimientos_manuales',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',k,'caja','pos','tipo',tipo,'sucursal','qa','monto',monto,'descripcion','Prueba '||k,'fecha',current_date,'hora','10:00','usuario','QA','categoria',cat,'metadata',meta)),'delete','[]'::jsonb),
 'caja_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',format('["[\"pos\",\"qa\"]",%s]',(select count(*) from public.caja_movimientos where caja_id='["pos","qa"]')),'caja_id','["pos","qa"]','orden',(select count(*) from public.caja_movimientos where caja_id='["pos","qa"]'),'tipo',tipo,'descripcion','Prueba '||k,'monto',monto,'hora','10:00','usuario','QA','medio_pago','Efectivo','metadata',jsonb_build_object('manualId',k))),'delete','[]'::jsonb))$$;
create or replace function pg_temp.prov(k text,tipo text,total numeric,meta jsonb,medio text default 'Efectivo') returns jsonb language sql as $$
 select jsonb_build_object('movimientos_proveedor',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',k,'proveedor_id','pvg','tipo',tipo,'fecha',current_date,'comprobante',k,'total',total,'medio',medio,'detalle','QA','metadata',meta||'{"sucursal":"qa"}')),'delete','[]'::jsonb))$$;
create or replace function pg_temp.guardar(u int,a text,p jsonb) returns jsonb language plpgsql as $$
declare out jsonb;begin perform pg_temp.login(u);out=public.profit_sharing_save(a,p);perform pg_temp.logout();return out;end$$;

do $t$
declare x jsonb;g jsonb;
begin
 -- Cuentas del Dueño: guarda todos los datos; el Administrador general no los carga ni los lee.
 x=pg_temp.guardar(1,'gasto.guardar',jsonb_build_object('id','g1','monto',900,'fecha',current_date,'detalle','Luz','rubro','Servicios','sucursal','qa','medio','Transferencia','comprobante','F 1','empleadoId','emg'));
 g=x#>'{gastos,0}';if g->>'rubro'<>'Servicios' or g->>'sucursal'<>'qa' or g->>'medio'<>'Transferencia' or g->>'comprobante'<>'F 1' or g->>'empleadoId'<>'emg' or g->>'usuario'<>'Owner QA' then raise exception '[datos] %',g;end if;
 x=pg_temp.guardar(1,'gasto.guardar',jsonb_build_object('id','g2','monto',1,'fecha',current_date,'detalle','Anterior'));if x#>>'{gastos,1,rubro}'<>'Otros gastos' then raise exception '[rubro por defecto] %',x;end if;
 begin perform pg_temp.guardar(1,'gasto.guardar',jsonb_build_object('id','g3','monto',1,'fecha',current_date,'detalle','x','rubro','Sueldos'));raise exception 'aceptado';exception when sqlstate '22023' then perform pg_temp.logout();end;
 begin perform pg_temp.guardar(6,'gasto.guardar',jsonb_build_object('id','g3','monto',1,'fecha',current_date,'detalle','x'));raise exception 'aceptado';exception when insufficient_privilege then perform pg_temp.logout();end;
 perform pg_temp.login(6);begin perform public.profit_sharing_load();raise exception 'aceptado';exception when insufficient_privilege then null;end;
 if exists(select 1 from pg_class c where c.relname='socios_gastos' and has_table_privilege('authenticated',c.oid,'select')) then raise exception '[lectura directa]';end if;

 -- Gasto de caja con rubro: se carga y se puede revertir; un sueldo no.
 perform pg_temp.expect_ok(6,'cash.entry',pg_temp.manual('gas','Combustible',100,'{"viaticoDe":"emg"}'),'{}','gasto con rubro');
 perform pg_temp.expect_ok(6,'cash.reverse',pg_temp.manual('gas-r',null,100,'{"reversoDe":"gas"}','ingreso'),'{"sourceId":"gas","reason":"cargado dos veces"}','reverso con rubro');

 -- Pago a proveedor en efectivo: caja y pago van juntos y coinciden.
 perform pg_temp.expect_denied(1,'cash.entry',pg_temp.manual('pp0','Pago a proveedor',400,'{"pagoProveedorId":"pago0"}'),'{}','42501','%coincidir%','salida sin pago');
 perform pg_temp.expect_denied(1,'provider.pay',pg_temp.prov('pago0','pago',400,'{"cajaManualId":"pp0"}'),'{}','42501','%descontarse%','pago sin salida');
 perform pg_temp.expect_denied(1,'provider.pay',pg_temp.prov('pago0','pago',400,'{"cajaManualId":"pp0"}')||pg_temp.manual('pp0','Pago a proveedor',300,'{"pagoProveedorId":"pago0"}'),'{}','42501','%coincidir%','importe distinto');
 perform pg_temp.expect_ok(6,'provider.pay',pg_temp.prov('pago1','pago',400,'{"cajaManualId":"pp1"}')||pg_temp.manual('pp1','Pago a proveedor',400,'{"pagoProveedorId":"pago1"}'),'{}','pago desde la caja');
 perform pg_temp.expect_ok(1,'provider.pay',pg_temp.prov('pago2','pago',50,'{"origenPago":"dueno"}'),'{}','pago con plata del Dueño');
 perform pg_temp.expect_denied(1,'cash.reverse',pg_temp.manual('pp1-r',null,400,'{"reversoDe":"pp1"}','ingreso'),'{"sourceId":"pp1","reason":"error de carga"}','42501','%operación específica%','reverso suelto');

 -- Anular el pago devuelve la plata a la caja; si no salió de una caja, no.
 perform pg_temp.expect_denied(1,'provider.void_payment',pg_temp.prov('an1','reverso_pago',400,'{"anulaPagoId":"pago1"}'),'{"paymentId":"pago1","reason":"error de carga"}','42501','%devolver%','anular sin devolver');
 perform pg_temp.expect_denied(1,'provider.void_payment',pg_temp.prov('an2','reverso_pago',50,'{"anulaPagoId":"pago2"}')||pg_temp.manual('an2-m','Pago a proveedor',50,'{"reversoDe":"pp1"}','ingreso'),'{"paymentId":"pago2","reason":"error de carga"}','42501','%no salió de una caja%','devolver de más');
 perform pg_temp.expect_ok(1,'provider.void_payment',pg_temp.prov('an1','reverso_pago',400,'{"anulaPagoId":"pago1"}')||pg_temp.manual('an1-m','Pago a proveedor',400,'{"reversoDe":"pp1"}','ingreso'),'{"paymentId":"pago1","reason":"error de carga"}','anular devolviendo');
 if (select metadata->>'motivoReverso' from public.movimientos_manuales where id='an1-m')<>'error de carga' then raise exception '[sello]';end if;

 -- Flete: una sola vez, desde una compra vigente; revertido, se puede volver a pagar.
 perform pg_temp.expect_denied(1,'cash.entry',pg_temp.manual('fx','Flete de compra',500,'{"ocId":"ocx"}'),'{}','42501','%desde su compra%','compra cancelada');
 perform pg_temp.expect_ok(6,'cash.entry',pg_temp.manual('f1','Flete de compra',500,'{"ocId":"ocg"}'),'{}','flete');
 perform pg_temp.expect_denied(6,'cash.entry',pg_temp.manual('f2','Flete de compra',500,'{"ocId":"ocg"}'),'{}','23505','%ya está pagado%','flete repetido');
 perform pg_temp.expect_ok(6,'cash.reverse',pg_temp.manual('f1-r',null,500,'{"reversoDe":"f1"}','ingreso'),'{"sourceId":"f1","reason":"era otra compra"}','reverso del flete');
 perform pg_temp.expect_ok(6,'cash.entry',pg_temp.manual('f3','Flete de compra',500,'{"ocId":"ocg"}'),'{}','flete otra vez');
end $t$;
rollback;
select 'modulo-gastos: OK' as resultado;
