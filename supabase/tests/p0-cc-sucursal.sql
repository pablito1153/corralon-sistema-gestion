-- P0 · R32 (D15): pago de cuenta corriente por sucursal, validado en el servidor.
-- Corre SOLO contra una base descartable (scripts/test-security-sql.mjs); todo se revierte al final.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
\i tests/sql/p0-helpers-cc.sql
begin;
-- Escenario multisucursal exclusivamente local: 'qa' y 'other' vienen de los fixtures ficticios.
insert into auth.users(id,email) values('00000000-0000-0000-0000-000000000006','admgen@qa.invalid') on conflict do nothing;
insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values('00000000-0000-0000-0000-000000000006','Admin general QA','admgen@qa.invalid','admin_general',true,true);
insert into public.cajas(id,canal,sucursal,abierta,monto_inicial) values('["pos","other"]','pos','other',true,0) on conflict(id) do update set abierta=true;

do $t$
declare n integer;a record;
begin
 -- 1) Deuda nacida en 'qa' (origen único): el pago en 'qa' se acepta sin trámites.
 perform pg_temp.seed_cc_debt('e1',9501,'qa',500);
 perform pg_temp.expect_ok(1,'account.collect',pg_temp.cc_payment_changes('e1','qa',100),'{}','pago en la sucursal de origen');
 if pg_temp.cc_balance('e1')<>400 then raise exception '[origen] saldo incorrecto %',pg_temp.cc_balance('e1');end if;

 -- 2) El mismo cliente pagando en OTRA sucursal: rechazado para el Dueño sin autorización,
 --    y rechazado para el Administrador general aun con motivo (solo el Dueño autoriza la excepción).
 perform pg_temp.expect_denied(1,'account.collect',pg_temp.cc_payment_changes('e1','other',100,'x'),'{}','42501','%sucursal de origen de la deuda (qa)%','otra sucursal sin autorización');
 perform pg_temp.expect_denied(6,'account.collect',pg_temp.cc_payment_changes('e1','other',100,'y'),jsonb_build_object('ccSucursal',jsonb_build_object('clienteId','e1','sucursal','other','motivo','El cliente vive cerca de la otra sucursal')),'42501','%Solo el Dueño puede autorizar%','admin general no autoriza');
 if pg_temp.cc_balance('e1')<>400 then raise exception '[rechazos] el saldo cambió por un intento rechazado';end if;

 -- 3) Motivo obligatorio y coincidencia exacta de cliente y sucursal.
 perform pg_temp.expect_denied(1,'account.collect',pg_temp.cc_payment_changes('e1','other',100,'z'),jsonb_build_object('ccSucursal',jsonb_build_object('clienteId','e1','sucursal','other','motivo','corto')),'22023','%exige un motivo%','motivo corto');
 perform pg_temp.expect_denied(1,'account.collect',pg_temp.cc_payment_changes('e1','other',100,'w'),jsonb_build_object('ccSucursal',jsonb_build_object('clienteId','e1','sucursal','qa','motivo','Motivo suficientemente largo')),'42501','%sucursal de origen%','autorización para otra sucursal');

 -- 4) Excepción autorizada por el Dueño con motivo: se acepta y queda auditada.
 perform pg_temp.expect_ok(1,'account.collect',pg_temp.cc_payment_changes('e1','other',100,'ok'),jsonb_build_object('ccSucursal',jsonb_build_object('clienteId','e1','sucursal','other','motivo','El cliente vive cerca de la otra sucursal')),'dueño autoriza otra sucursal');
 if pg_temp.cc_balance('e1')<>300 then raise exception '[excepción] saldo incorrecto';end if;
 select * into a from public.auditoria where accion='cc.pago_otra_sucursal' and registro='e1';
 if a.usuario_id<>'00000000-0000-0000-0000-000000000001' or a.despues->>'sucursalOrigen'<>'qa' or a.despues->>'sucursalPago'<>'other' then raise exception '[excepción] auditoría incompleta: %',to_jsonb(a);end if;

 -- 5) La autorización no se arrastra: otro pago en 'other' sin autorización vuelve a rechazarse.
 perform pg_temp.expect_denied(1,'account.collect',pg_temp.cc_payment_changes('e1','other',50,'otra'),'{}','42501','%sucursal de origen de la deuda (qa)%','la autorización no se reutiliza');

 -- 6) Deuda en DOS sucursales: el sistema no inventa una imputación; el pago se acepta y queda documentado.
 perform pg_temp.seed_cc_debt('e2',9502,'qa',300);
 perform pg_temp.seed_cc_debt('e2',9503,'other',200);
 perform pg_temp.expect_ok(1,'account.collect',pg_temp.cc_payment_changes('e2','other',100),'{}','origen múltiple en cualquiera de las dos');
 perform pg_temp.expect_ok(1,'account.collect',pg_temp.cc_payment_changes('e2','qa',100,'q'),'{}','origen múltiple en la otra');

 -- 7) Un movimiento cuyo origen no se puede ubicar tampoco se restringe.
 perform pg_temp.seed_cc_debt('e3',9504,'qa',300);
 insert into public.cuenta_corriente_movimientos(id,cliente_id,fecha,tipo,monto,comprobante,observacion,orden) values('["e3",5]','e3',current_date,'venta',50,'REF-RARA','sin venta ubicable',5);
 perform pg_temp.expect_ok(1,'account.collect',pg_temp.cc_payment_changes('e3','other',100),'{}','origen no ubicable');

 -- 8) Los pagos que reducen un saldo histórico excedido siguen permitidos.
 perform pg_temp.seed_cc_debt('e4',9505,'qa',900);
 update public.clientes set limite_credito=100 where id='e4';
 perform pg_temp.expect_ok(1,'account.collect',pg_temp.cc_payment_changes('e4','qa',300),'{}','pago sobre un saldo excedido');
 if pg_temp.cc_balance('e4')<>600 then raise exception '[histórico] el pago no redujo el saldo';end if;
end $t$;
rollback;
select 'p0-cc-sucursal: OK' as resultado;
