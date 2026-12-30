-- 23/12/2026 · Reparto de ganancias (20261223183427_reparto_ganancias.sql). Corre SOLO contra una base descartable; todo se revierte al final.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
insert into auth.users(id,email) values('00000000-0000-0000-0000-000000000006','admgen@qa.invalid'),('00000000-0000-0000-0000-000000000007','socio@qa.invalid') on conflict do nothing;
insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values('00000000-0000-0000-0000-000000000006','Admin general QA','admgen@qa.invalid','admin_general',true,true),('00000000-0000-0000-0000-000000000007','Socio QA','socio@qa.invalid','socio',true,true);
insert into public.movimientos_manuales(id,caja,tipo,sucursal,monto,descripcion,fecha,categoria) values('rg-ret','pos','egreso','qa',5000,'Retiro QA',current_date,'Retiro del dueño'),('rg-gas','pos','egreso','qa',100,'Nafta',current_date,'Combustible');

create or replace function pg_temp.save(u int,a text,p jsonb) returns jsonb language plpgsql as $$
declare out jsonb;begin perform pg_temp.login(u);execute 'set local role authenticated';out=public.profit_sharing_save(a,p);execute 'reset role';perform pg_temp.logout();return out;end$$;
create or replace function pg_temp.falla(u int,a text,p jsonb,estado text,que text) returns void language plpgsql as $$
begin
 begin perform pg_temp.save(u,a,p);exception when others then execute 'reset role';perform pg_temp.logout();if sqlstate<>estado then raise exception '[%] % %',que,sqlstate,sqlerrm;end if;return;end;
 raise exception '[%] se aceptó',que;
end$$;
create or replace function pg_temp.mes(per text,res numeric,partes jsonb,arr numeric default 0) returns jsonb language sql as $$
 select jsonb_build_object('periodo',per,'distribuible',greatest(0,res),'partes',partes,'revision',pg_temp.rev(),
  'resumen',jsonb_build_object('ganancia',res-arr,'comisiones',0,'gastos',0,'sueldos',0,'gastosFuera',0,'propio',res-arr,'ajustes',0,'arrastre',arr,'resultado',res,'congelado','{"pos:1":[70,0]}'::jsonb))$$;

do $t$
declare x jsonb;p1 text=to_char(now()-interval '3 months','YYYY-MM');p2 text=to_char(to_date(p1,'YYYY-MM')+interval '1 month','YYYY-MM');p3 text=to_char(to_date(p1,'YYYY-MM')+interval '2 months','YYYY-MM');
 hoy text=to_char(now() at time zone 'America/Argentina/Buenos_Aires','YYYY-MM');partes jsonb;n int;
begin
 -- Solo el Dueño carga socios; los porcentajes no pasan de 100.
 perform pg_temp.falla(6,'socio.guardar','{"id":"s1","nombre":"Ana","porcentaje":60}','42501','administrador general');
 perform pg_temp.falla(7,'socio.guardar','{"id":"s1","nombre":"Ana","porcentaje":60}','42501','socio');
 perform pg_temp.save(1,'socio.guardar','{"id":"s1","nombre":"Ana","porcentaje":60,"perfilId":"00000000-0000-0000-0000-000000000007"}');
 perform pg_temp.save(1,'socio.guardar','{"id":"s2","nombre":"Beto","porcentaje":30}');
 perform pg_temp.falla(1,'socio.guardar','{"id":"s3","nombre":"Caro","porcentaje":11}','22023','más de 100');
 perform pg_temp.falla(1,'socio.guardar','{"id":"s2","nombre":"Beto","porcentaje":30,"perfilId":"00000000-0000-0000-0000-000000000007"}','23505','usuario repetido');

 -- Retiros: el de caja toma el importe del movimiento y no se anota dos veces.
 x=pg_temp.save(1,'retiro.guardar','{"id":"r1","socioId":"s1","manualId":"rg-ret","monto":1,"fecha":"2020-01-01"}');
 if (x#>>'{retiros,0,monto}')::numeric<>5000 then raise exception '[importe de caja] %',x->'retiros';end if;
 perform pg_temp.falla(1,'retiro.guardar','{"id":"r2","socioId":"s2","manualId":"rg-ret"}','23505','retiro repetido');
 perform pg_temp.falla(1,'retiro.guardar','{"id":"r2","socioId":"s2","manualId":"rg-gas"}','22023','no es retiro');
 perform pg_temp.save(1,'retiro.guardar',jsonb_build_object('id','r3','socioId','s2','monto',700,'fecha',current_date));
 x=pg_temp.save(1,'gasto.guardar',jsonb_build_object('id','g1','monto',900,'fecha',current_date,'detalle','Alquiler'));
 x=pg_temp.save(1,'gasto.anular','{"id":"g1"}');if not (x#>>'{gastos,0,anulado}')::boolean then raise exception '[anular gasto]';end if;
 perform pg_temp.falla(1,'gasto.guardar',jsonb_build_object('id','g2','monto',0,'fecha',current_date,'detalle','x'),'23514','importe cero');

 -- Cierre: en orden, terminado, con la cuenta y los porcentajes correctos.
 partes='[{"socioId":"s1","nombre":"Ana","porcentaje":60,"monto":600},{"socioId":"s2","nombre":"Beto","porcentaje":30,"monto":300}]';
 perform pg_temp.falla(1,'mes.cerrar',pg_temp.mes(hoy,1000,partes),'22023','mes en curso');
 perform pg_temp.falla(1,'mes.cerrar',pg_temp.mes(p1,1000,jsonb_set(partes,'{0,monto}','900')),'PT409','parte inflada');
 perform pg_temp.falla(1,'mes.cerrar',pg_temp.mes(p1,1000,partes-1),'PT409','falta un socio');
 perform pg_temp.falla(1,'mes.cerrar',pg_temp.mes(p1,1000,partes)||'{"distribuible":2000}','22023','distribuible distinto');
 perform pg_temp.falla(1,'mes.cerrar',pg_temp.mes(p1,1000,partes)||'{"revision":-1}','PT409','datos viejos');
 perform pg_temp.save(1,'mes.cerrar',pg_temp.mes(p1,1000,partes));
 perform pg_temp.falla(1,'mes.cerrar',pg_temp.mes(p1,1000,partes),'PT409','mes repetido');
 perform pg_temp.falla(1,'mes.cerrar',pg_temp.mes(p3,1000,partes),'PT409','salteado');
 partes='[{"socioId":"s1","nombre":"Ana","porcentaje":60,"monto":0},{"socioId":"s2","nombre":"Beto","porcentaje":30,"monto":0}]';
 perform pg_temp.save(1,'mes.cerrar',pg_temp.mes(p2,-200,partes));
 perform pg_temp.falla(1,'mes.reabrir',jsonb_build_object('periodo',p1,'motivo','error de carga'),'22023','no es el último');
 perform pg_temp.save(1,'mes.reabrir',jsonb_build_object('periodo',p2,'motivo','error de carga'));
 perform pg_temp.save(1,'mes.cerrar',pg_temp.mes(p2,-200,partes));

 -- El socio ve solo lo suyo y nada del negocio.
 perform pg_temp.login(7);execute 'set local role authenticated';
 x=public.profit_sharing_load();
 if x ?| array['socios','gastos'] or x::text like '%Beto%' or x::text like '%congelado%' or (x#>>'{meses,0,monto}')::numeric<>600 or jsonb_array_length(x->'retiros')<>1 then raise exception '[vista del socio] %',x;end if;
 x=public.load_business_data();
 if exists(select 1 from jsonb_each(x->'tables') t where t.key not in('roles','sucursales','configuracion_empresa') and jsonb_array_length(t.value)>0) or jsonb_array_length(x->'profiles')<>1 then raise exception '[carga del socio]';end if;
 if not (public.get_business_identity()->>'partner')::boolean or not (public.sync_changes(0)->>'full')::boolean then raise exception '[identidad]';end if;
 if public.business_can('module:ventas') or public.business_can('verCostos') or not public.business_can('module:reparto') then raise exception '[permisos del socio]';end if;
 begin perform 1 from public.ventas;raise exception '[ventas visibles]';exception when insufficient_privilege then null;end;
 begin perform 1 from public.productos;raise exception '[productos visibles]';exception when insufficient_privilege then null;end;
 begin perform 1 from public.socios;raise exception '[tabla abierta]';exception when insufficient_privilege then null;end;
 execute 'reset role';

 -- El reverso en caja borra el retiro de su cuenta.
 perform pg_temp.logout();
 insert into public.movimientos_manuales(id,caja,tipo,sucursal,monto,descripcion,fecha,metadata) values('rg-rev','pos','ingreso','qa',5000,'Reverso',current_date,'{"reversoDe":"rg-ret"}');
 perform pg_temp.login(7);if jsonb_array_length(public.profit_sharing_load()->'retiros')<>0 then raise exception '[reverso]';end if;

 -- El Administrador general no entra ni ve el rastro en la auditoría; el Dueño sí.
 perform pg_temp.login(6);begin perform public.profit_sharing_load();raise exception '[admin entra]';exception when insufficient_privilege then null;end;
 execute 'set local role authenticated';select count(*) into n from public.auditoria where tabla like 'socios%';if n<>0 then raise exception '[auditoría del admin] %',n;end if;
 perform pg_temp.login(1);select count(*) into n from public.auditoria where tabla like 'socios%';if n<8 then raise exception '[auditoría del dueño] %',n;end if;
 execute 'reset role';
end $t$;
rollback;
select 'reparto-ganancias: OK' as resultado;
