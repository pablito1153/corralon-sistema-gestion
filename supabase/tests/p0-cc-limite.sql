-- P0 · R24 + X1 (D12): límite de cuenta corriente y permisos en servidor.
-- 17/12/2026: nadie supera el límite (20261217121000_cc_limite_sin_excepciones): ya no hay autorización de excesos.
-- Corre SOLO contra una base descartable (scripts/test-security-sql.mjs); todo se revierte al final.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
-- Administrador general ficticio (los fixtures traen dueño, administración, punto de venta, despacho y un rol propio).
insert into auth.users(id,email) values('00000000-0000-0000-0000-000000000006','admgen@qa.invalid') on conflict do nothing;
insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values('00000000-0000-0000-0000-000000000006','Admin general QA','admgen@qa.invalid','admin_general',true,true);

do $t$
declare r jsonb;a record;lim numeric;
begin
 -- 0) Permisos por rol: solo Dueño y Administrador general fijan límites y autorizan excesos.
 if exists(select 1 from public.roles where id not in('dueno','admin_general') and acciones && array['ctaCteLimite','ctaCteExceder']::text[]) then raise exception '[permisos] otro rol conserva ctaCteLimite o ctaCteExceder';end if;
 if not exists(select 1 from public.roles where id='admin_general' and 'ctaCteExceder'=any(acciones) and 'ctaCteLimite'=any(acciones)) then raise exception '[permisos] el Administrador general debe tener ambos permisos';end if;

 -- 1) Dentro del límite: Administración cobra sin autorización.
 perform pg_temp.seed_cc('c1',1000,9101,500);
 perform pg_temp.expect_ok(2,'sale.collect',pg_temp.cc_collect_changes('c1',9101,500),'{}','dentro del límite');
 if pg_temp.cc_balance('c1')<>500 then raise exception '[dentro] saldo incorrecto';end if;

 -- 2) Sobre el límite (17/12/2026: sin excepciones): nadie lo supera, tampoco el Dueño ni el Administrador general,
 --    aunque manden el contexto de autorización viejo; no queda nada escrito.
 perform pg_temp.seed_cc('c2',100,9102,150);
 perform pg_temp.expect_denied(2,'sale.collect',pg_temp.cc_collect_changes('c2',9102,150),'{}','42501','%supera el límite de cuenta corriente%','Administración');
 perform pg_temp.expect_denied(1,'sale.collect',pg_temp.cc_collect_changes('c2',9102,150),'{}','42501','%supera el límite de cuenta corriente%','Dueño');
 perform pg_temp.expect_denied(1,'sale.collect',pg_temp.cc_collect_changes('c2',9102,150),jsonb_build_object('ccExceso',jsonb_build_object('clienteId','c2','motivo','Cliente habitual, autoriza el dueño')),'42501','%supera el límite de cuenta corriente%','Dueño con la autorización vieja');
 perform pg_temp.expect_denied(6,'sale.collect',pg_temp.cc_collect_changes('c2',9102,150),jsonb_build_object('ccExceso',jsonb_build_object('clienteId','c2','motivo','Autoriza el administrador general')),'42501','%supera el límite de cuenta corriente%','Administrador general con la autorización vieja');
 perform pg_temp.expect_denied(3,'sale.collect',pg_temp.cc_collect_changes('c2',9102,150),'{}','42501','Tu rol no permite la operación%','Punto de venta');
 if pg_temp.cc_balance('c2')<>0 then raise exception '[rechazo] quedó deuda de una operación rechazada';end if;
 if exists(select 1 from public.cc_excesos_autorizados) then raise exception '[rechazos] quedó una autorización de exceso';end if;

 -- 3) Subiendo el límite, la misma venta pasa.
 perform pg_temp.login(6);
 perform public.commit_business_operation('data.edit',jsonb_build_object('clientes',jsonb_build_object('upsert',jsonb_build_array((select to_jsonb(c)||'{"limite_credito":200}'::jsonb from public.clientes c where id='c2')),'delete','[]'::jsonb)),pg_temp.rev(),gen_random_uuid(),'{}');
 perform pg_temp.expect_ok(2,'sale.collect',pg_temp.cc_collect_changes('c2',9102,150),'{}','con el límite subido');
 if pg_temp.cc_balance('c2')<>150 then raise exception '[límite subido] saldo incorrecto';end if;

 -- 4) Saldo histórico que ya supera el límite: un incremento nuevo se rechaza; los pagos siguen permitidos.
 perform pg_temp.seed_cc('c4',100,9104,30,150);
 if pg_temp.cc_balance('c4')<>150 then raise exception '[histórico] saldo previo alterado';end if;
 perform pg_temp.expect_denied(1,'sale.collect',pg_temp.cc_collect_changes('c4',9104,30),'{}','42501','%supera el límite de cuenta corriente%','histórico');

 -- 9) Límite: Administración ya no lo modifica (se conserva el valor); el Administrador general sí.
 perform pg_temp.login(2);
 perform public.commit_business_operation('data.edit',jsonb_build_object('clientes',jsonb_build_object('upsert',jsonb_build_array((select to_jsonb(c)||'{"limite_credito":9999999}'::jsonb from public.clientes c where id='c1')),'delete','[]'::jsonb)),pg_temp.rev(),gen_random_uuid(),'{}');
 if (select limite_credito from public.clientes where id='c1')<>1000 then raise exception '[límite] Administración pudo modificar el límite';end if;
 perform pg_temp.login(6);
 perform public.commit_business_operation('data.edit',jsonb_build_object('clientes',jsonb_build_object('upsert',jsonb_build_array((select to_jsonb(c)||'{"limite_credito":2000}'::jsonb from public.clientes c where id='c1')),'delete','[]'::jsonb)),pg_temp.rev(),gen_random_uuid(),'{}');
 if (select limite_credito from public.clientes where id='c1')<>2000 then raise exception '[límite] el Administrador general no pudo modificar el límite';end if;

 -- 10) Los roles personalizados no pueden recibir los permisos de crédito (ni por la API).
 perform pg_temp.login(1);
 begin
  update public.roles set acciones=acciones||array['ctaCteExceder'] where id='qa_custom';
  raise exception '[roles] un rol personalizado recibió ctaCteExceder';
 exception when sqlstate '42501' then null;end;
end $t$;
rollback;
select 'p0-cc-limite: OK' as resultado;
