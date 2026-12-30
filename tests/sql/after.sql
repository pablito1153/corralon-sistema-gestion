
begin;
select qa.login(2);
select qa.assert_denied($q$select qa.legacy('ventas','9001','{"total":1}')$q$,'legacy RPC cannot edit charged sales');
select qa.assert_denied($q$select qa.op('sale.collect','ventas','9001','{"total":1}')$q$,'cash operation cannot rewrite historical totals');
select qa.assert_denied($q$select qa.op('cash.approve','cierres_caja','qa-close','{"estado":"controlado"}')$q$,'cashier cannot approve');
select qa.assert_denied($q$select qa.op('stock.adjust','stock_sucursal','["QA","qa"]','{"cantidad":999}')$q$,'inventory needs a causal movement');
select qa.assert_denied($q$select qa.op('cash.entry','movimientos_caja','qa-transfer','{"monto":1}')$q$,'posted financial entry cannot be rewritten');
select qa.login(3);
select qa.assert_denied($q$select qa.op('sale.cancel','ventas','9001','{"estado":"cancelado"}')$q$,'seller cannot cancel paid sale');
select qa.assert_denied($q$select qa.op('transfer.verify','movimientos_caja','qa-transfer','{"acreditacion":"acreditada"}')$q$,'seller cannot verify transfer');
select qa.login(4);
select qa.assert_denied($q$select qa.op('sale.collect','ventas','9001','{"total":1}')$q$,'dispatch cannot collect or change money');
select qa.login(5);
select qa.assert_denied($q$select qa.op('employee.manage','empleados','qa','{"puesto":"Gerente"}')$q$,'attendance-only custom role cannot change employment');
select qa.assert_denied($q$select qa.op('payroll.advance','adelantos_sueldo','qa-forged','{"empleado_id":"qa","monto":100,"fecha":"2026-10-16"}')$q$,'attendance-only custom role cannot issue advances');
select qa.assert_denied($q$select qa.op('attendance.correct','asistencias','qa-forged','{"empleado_id":"qa"}','{"reason":"Justificación falsa"}')$q$,'custom role cannot administratively correct');
select qa.assert_denied($q$select qa.op('attendance.clock','asistencias','qa-attendance','{"ingreso":"08:00","salida":"12:00"}')$q$,'ordinary attendance cannot rewrite another day');
select qa.login(1);
-- A justified inventory adjustment must still work atomically and be audited.
do $$declare changes jsonb;request uuid=gen_random_uuid();revision bigint;begin
 changes=qa.change('stock_sucursal','["QA","qa"]','{"cantidad":105}')||qa.change('movimientos_stock','qa-adjust','{"codigo":"QA","sucursal":"qa","tipo":"ingreso","cantidad":5,"observacion":"Ingreso ficticio justificado"}');
 select b.revision into revision from public.business_revision b where id;
 perform public.commit_business_operation('stock.adjust',changes,revision,request,'{}');
 if (select cantidad from public.stock_sucursal where id='["QA","qa"]') is distinct from 105 then raise exception 'Legitimate adjustment failed';end if;
 if not exists(select 1 from public.auditoria where solicitud_id=request and accion='stock.adjust' and usuario_id=auth.uid()) then raise exception 'Missing stock audit';end if;
 -- A retry with the same request must not apply the movement twice.
 perform public.commit_business_operation('stock.adjust',changes,revision,request,'{}');
 if (select count(*) from public.movimientos_stock where id='qa-adjust')<>1 or (select cantidad from public.stock_sucursal where id='["QA","qa"]')<>105 then raise exception 'Stock retry duplicated';end if;
 raise notice 'PASS legitimate: justified stock adjustment, audit and idempotent retry';
end$$;
select qa.assert_denied($q$select qa.op('stock.adjust','stock_sucursal','["QA","qa"]','{"cantidad":999}')$q$,'owner also needs a causal stock movement');
do $$begin
 if (select cantidad from public.stock_sucursal where id='["QA","qa"]') is distinct from 105 then raise exception 'Failed operation did not roll back stock';end if;
 raise notice 'PASS atomic rollback: rejected stock update preserved balance';
end$$;
do $$begin perform qa.op('attendance.correct','asistencias','qa-attendance','{"ingreso":"08:00","salida":"12:00"}','{"reason":"Planilla ficticia de prueba"}');raise notice 'PASS legitimate: attendance correction';end$$;
do $$begin if not exists(select 1 from public.asistencias where id='qa-attendance' and metadata->>'corregidoPorId'=auth.uid()::text) then raise exception 'Correction missing server actor';end if;end$$;
do $$begin perform qa.op('cash.approve','cierres_caja','qa-close','{"estado":"controlado","recontado":100,"controlado_por":"Forged browser name"}');raise notice 'PASS legitimate: closing approval';end$$;
do $$begin
 if (select controlado_por from public.cierres_caja where id='qa-close')<>'Owner QA' then raise exception 'Approver was not derived from Auth';end if;
 if not exists(select 1 from public.auditoria where solicitud_id is not null and accion='cash.approve' and usuario_id=auth.uid()) then raise exception 'Missing operation audit';end if;
end$$;
select qa.assert_denied($q$select qa.op('cash.approve','cierres_caja','qa-close','{"recontado":200}')$q$,'approved closing immutable even for owner');
do $$begin perform qa.op('transfer.verify','movimientos_caja','qa-transfer','{"acreditacion":"acreditada"}');raise notice 'PASS legitimate: transfer verification';end$$;
do $$begin if not exists(select 1 from public.movimientos_caja where id='qa-transfer' and metadata->>'verificadoPorId'=auth.uid()::text and metadata->>'verificadoPor'='Owner QA') then raise exception 'Verification was not server stamped';end if;end$$;
select qa.assert_denied($q$select qa.op('attendance.correct','asistencias','qa-nonexistent','{"empleado_id":"qa"}','{"reason":" "}')$q$,'even owner needs existing attendance and a reason');
do $$begin
 if has_function_privilege('authenticated','business_internal.apply_business_changes(jsonb,bigint,uuid)','EXECUTE') then raise exception 'Internal core exposed';end if;
 if has_table_privilege('authenticated','public.movimientos_caja','UPDATE') then raise exception 'Direct ledger writes exposed';end if;
 if to_regprocedure('public.save_business_snapshot(jsonb,bigint)') is not null or to_regprocedure('public.load_business_snapshot()') is not null or to_regprocedure('public.publish_catalog(jsonb,jsonb)') is not null or to_regprocedure('public.project_business_catalog()') is not null then raise exception 'Obsolete snapshot writer unexpectedly exists';end if;
 raise notice 'PASS structural: private core, direct ledger privileges and removed legacy writers';
end$$;
rollback;
