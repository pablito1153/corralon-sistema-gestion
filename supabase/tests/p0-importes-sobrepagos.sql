-- P0 auditoría 22/11/2026 (B1, B2): topes de importe y sobrepago de proveedores del lado del servidor.
-- ESTADO: escrita, NO ejecutada todavía (no hay PostgreSQL local en la máquina de desarrollo).
-- Correr SOLO contra una base descartable con scripts/test-security-sql.mjs; todo se revierte al final.
do $qa$
declare
  owner_id uuid;
  branch_id text;
  provider_id text = 'qa-prov-' || gen_random_uuid()::text;
  employee_id text = 'qa-emp-' || gen_random_uuid()::text;
  before_revision bigint;
  version bigint;
  response jsonb;
  constraint_name text;
  steps jsonb = '[]';
  result jsonb;
begin
  select revision into before_revision from public.business_revision where id;
  select id into owner_id from public.perfiles where rol_id='dueno' and activo limit 1;
  select id into branch_id from public.sucursales where activa limit 1;
  if owner_id is null or branch_id is null then raise exception 'missing_test_identity_or_branch'; end if;
  begin
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    version=before_revision;
    -- Fixtures: proveedor, empleado y una factura de 1.210.
    response=public.commit_business_changes(jsonb_build_object(
      'proveedores',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',provider_id,'nombre','QA sobrepago')),'delete','[]'::jsonb)),
      version,gen_random_uuid());
    version=(response->>'revision')::bigint;
    response=public.commit_business_operation('employee.manage',jsonb_build_object(
      'empleados',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',employee_id,'nombre','QA adelanto','puesto','Peon','sucursal',branch_id,'activo',true)),'delete','[]'::jsonb)),
      version,gen_random_uuid(),'{}'::jsonb);
    version=(response->>'revision')::bigint;
    response=public.commit_business_operation('provider.record',jsonb_build_object('movimientos_proveedor',jsonb_build_object('upsert',jsonb_build_array(
      jsonb_build_object('id',provider_id||'-f1','proveedor_id',provider_id,'tipo','factura','fecha',current_date,'neto',1000,'iva',210,'total',1210,'sucursal',branch_id,'detalle','QA factura')),
      'delete','[]'::jsonb)),version,gen_random_uuid(),'{}'::jsonb);
    version=(response->>'revision')::bigint;

    -- 1) Sobrepago SIN confirmación: se rechaza y no deja rastro.
    begin
      perform public.commit_business_operation('provider.pay',jsonb_build_object('movimientos_proveedor',jsonb_build_object('upsert',jsonb_build_array(
        jsonb_build_object('id',provider_id||'-p-sobre','proveedor_id',provider_id,'tipo','pago','fecha',current_date,'total',5000,'medio','Transferencia','sucursal',branch_id)),'delete','[]'::jsonb)),
        version,gen_random_uuid(),'{}'::jsonb);
      raise exception 'overpayment_accepted_without_confirmation';
    exception when sqlstate '22023' then
      if sqlerrm not like 'El pago supera la deuda%' then raise exception 'unexpected_message: %',sqlerrm; end if;
    end;
    if exists(select 1 from public.movimientos_proveedor where id=provider_id||'-p-sobre') or (select revision from public.business_revision where id)<>version then raise exception 'rejected_overpayment_not_atomic'; end if;
    steps=steps||jsonb_build_array(jsonb_build_object('case','sobrepago_sin_confirmar','status','rejected_atomically'));

    -- 2) Pago exacto sin declaración: se acepta.
    response=public.commit_business_operation('provider.pay',jsonb_build_object('movimientos_proveedor',jsonb_build_object('upsert',jsonb_build_array(
      jsonb_build_object('id',provider_id||'-p-exacto','proveedor_id',provider_id,'tipo','pago','fecha',current_date,'total',1210,'medio','Transferencia','sucursal',branch_id)),'delete','[]'::jsonb)),
      version,gen_random_uuid(),'{}'::jsonb);
    version=(response->>'revision')::bigint;
    steps=steps||jsonb_build_array(jsonb_build_object('case','pago_exacto','status','pass'));

    -- 3) Sobrepago CON confirmación declarada: se acepta (queda saldo a favor).
    response=public.commit_business_operation('provider.pay',jsonb_build_object('movimientos_proveedor',jsonb_build_object('upsert',jsonb_build_array(
      jsonb_build_object('id',provider_id||'-p-confirmado','proveedor_id',provider_id,'tipo','pago','fecha',current_date,'total',300,'medio','Transferencia','sucursal',branch_id)),'delete','[]'::jsonb)),
      version,gen_random_uuid(),jsonb_build_object('sobrepagoConfirmado',true));
    version=(response->>'revision')::bigint;
    steps=steps||jsonb_build_array(jsonb_build_object('case','sobrepago_confirmado','status','pass'));

    -- 4) Tope de importe de un pago: 60.000.000 aun confirmado se rechaza por constraint.
    begin
      perform public.commit_business_operation('provider.pay',jsonb_build_object('movimientos_proveedor',jsonb_build_object('upsert',jsonb_build_array(
        jsonb_build_object('id',provider_id||'-p-tope','proveedor_id',provider_id,'tipo','pago','fecha',current_date,'total',60000000,'medio','Transferencia','sucursal',branch_id)),'delete','[]'::jsonb)),
        version,gen_random_uuid(),jsonb_build_object('sobrepagoConfirmado',true));
      raise exception 'payment_over_cap_accepted';
    exception when check_violation then
      get stacked diagnostics constraint_name=CONSTRAINT_NAME;
      if constraint_name<>'movimientos_proveedor_pago_razonable' then raise exception 'unexpected_constraint: %',constraint_name; end if;
    end;
    steps=steps||jsonb_build_array(jsonb_build_object('case','pago_sobre_tope','status','rejected_atomically'));

    -- 5) Adelantos: 60.000.000 y 0 se rechazan por constraint; 1.000 se acepta.
    for i in 1..2 loop
      begin
        perform public.commit_business_operation('payroll.advance',jsonb_build_object('adelantos_sueldo',jsonb_build_object('upsert',jsonb_build_array(
          jsonb_build_object('id',employee_id||'-a'||i,'empleado_id',employee_id,'fecha',current_date,'monto',case i when 1 then 60000000 else 0 end)),'delete','[]'::jsonb)),
          version,gen_random_uuid(),'{}'::jsonb);
        raise exception 'invalid_advance_accepted_%',i;
      exception when check_violation then
        get stacked diagnostics constraint_name=CONSTRAINT_NAME;
        if constraint_name<>'adelantos_sueldo_monto_razonable' then raise exception 'unexpected_constraint: %',constraint_name; end if;
      end;
    end loop;
    response=public.commit_business_operation('payroll.advance',jsonb_build_object('adelantos_sueldo',jsonb_build_object('upsert',jsonb_build_array(
      jsonb_build_object('id',employee_id||'-a-ok','empleado_id',employee_id,'fecha',current_date,'monto',1000)),'delete','[]'::jsonb)),
      version,gen_random_uuid(),'{}'::jsonb);
    steps=steps||jsonb_build_array(jsonb_build_object('case','adelantos_topes','status','pass'));

    result=jsonb_build_object('status','pass','steps',steps);
    raise exception using errcode='P0001',message='QA_EXPECTED_ROLLBACK';
  exception when others then
    if sqlstate<>'P0001' or sqlerrm<>'QA_EXPECTED_ROLLBACK' then
      result=jsonb_build_object('status','fail','code',sqlstate,'error',sqlerrm,'steps',steps);
    end if;
  end;
  result=result||jsonb_build_object('rolledBack',(select revision=before_revision from public.business_revision where id));
  if result->>'status'<>'pass' or (result->>'rolledBack')<>'true' then raise exception 'P0_IMPORTES_FAIL: %',result; end if;
  perform set_config('qa.p0_importes',result::text,false);
end;
$qa$;
select current_setting('qa.p0_importes')::jsonb as test_result;
