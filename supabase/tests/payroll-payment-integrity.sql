-- Run against a project with an active owner. All test data is rolled back.
do $qa$
declare
  owner_id uuid;
  branch_id text;
  employee_id text = 'qa-payroll-' || gen_random_uuid()::text;
  payment_id text = 'qa-driver-payment-' || gen_random_uuid()::text;
  before_revision bigint;
  version bigint;
  response jsonb;
  item record;
  constraint_name text;
  steps jsonb = '[]';
  result jsonb;
  changes jsonb;
begin
  select revision into before_revision from public.business_revision where id;
  select id into owner_id from public.perfiles where rol_id='dueno' and activo limit 1;
  select id into branch_id from public.sucursales where activa limit 1;
  if owner_id is null or branch_id is null then raise exception 'missing_test_identity_or_branch'; end if;
  begin
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    version=before_revision;
    response=public.commit_business_changes(jsonb_build_object('empleados',jsonb_build_object(
      'upsert',jsonb_build_array(jsonb_build_object('id',employee_id,'nombre','QA integridad de pagos','puesto','Chofer','sucursal',branch_id,'activo',true)),
      'delete','[]'::jsonb)),version,gen_random_uuid());
    version=(response->>'revision')::bigint;
    for item in select * from (values
      ('liquidaciones_sueldo','neto',jsonb_build_object('empleado_id',employee_id,'bruto',0,'adelantos',1000,'neto',-1000),'liquidaciones_sueldo_neto_no_negativo'),
      ('liquidaciones_sueldo','neto_nan',jsonb_build_object('empleado_id',employee_id,'neto','NaN'),'liquidaciones_sueldo_neto_no_negativo'),
      ('movimientos_manuales','egreso_negativo',jsonb_build_object('sucursal',branch_id,'categoria','Sueldos','tipo','egreso','monto',-1000),'movimientos_manuales_sueldos_no_negativos'),
      ('viajes_proveedor','pago_huerfano',jsonb_build_object('chofer_id',employee_id,'pagado_chofer',payment_id),'viajes_proveedor_pago_chofer_fkey'),
      ('fletes','pago_huerfano',jsonb_build_object('chofer_id',employee_id,'pagado_chofer',payment_id),'fletes_pago_chofer_fkey'),
      ('trabajos_transporte','pago_huerfano',jsonb_build_object('chofer_id',employee_id,'pagado_chofer',payment_id),'trabajos_transporte_pago_chofer_fkey'),
      ('adelantos_chofer','pago_huerfano',jsonb_build_object('empleado_id',employee_id,'descontado',payment_id),'adelantos_chofer_pago_fkey')
    ) cases(table_name,case_name,payload,expected_constraint) loop
      begin
        set constraints all deferred;
        -- Include another change to prove the whole rejected RPC is atomic.
        changes=jsonb_build_object(
          'empleados',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',employee_id,'nombre','SHOULD_ROLL_BACK','puesto','Chofer','sucursal',branch_id,'activo',true)),'delete','[]'::jsonb),
          item.table_name,jsonb_build_object('upsert',jsonb_build_array(item.payload||jsonb_build_object('id','qa-invalid-'||gen_random_uuid()::text)),'delete','[]'::jsonb));
        perform public.commit_business_changes(changes,version,gen_random_uuid());
        raise exception 'invalid_payment_accepted: %/%',item.table_name,item.case_name;
      exception when check_violation or foreign_key_violation then
        get stacked diagnostics constraint_name=CONSTRAINT_NAME;
        if constraint_name<>item.expected_constraint then raise exception 'unexpected_constraint: %',constraint_name; end if;
      end;
      if (select nombre from public.empleados where id=employee_id)<>'QA integridad de pagos'
         or (select revision from public.business_revision where id)<>version then
        raise exception 'rejected_mutation_not_atomic';
      end if;
      steps=steps||jsonb_build_array(jsonb_build_object('table',item.table_name,'case',item.case_name,'status','rejected_atomically'));
    end loop;

    -- A valid payout and its concepts must be accepted in one RPC, regardless of table order.
    set constraints all deferred;
    changes=jsonb_build_object(
      'pagos_chofer',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',payment_id,'empleado_id',employee_id,'neto',25500)),'delete','[]'::jsonb),
      'viajes_proveedor',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',employee_id||'-viaje','chofer_id',employee_id,'pagado_chofer',payment_id)),'delete','[]'::jsonb),
      'fletes',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',employee_id||'-flete','chofer_id',employee_id,'pagado_chofer',payment_id)),'delete','[]'::jsonb),
      'trabajos_transporte',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',employee_id||'-interno','chofer_id',employee_id,'pagado_chofer',payment_id)),'delete','[]'::jsonb),
      'adelantos_chofer',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',employee_id||'-adelanto','empleado_id',employee_id,'descontado',payment_id)),'delete','[]'::jsonb));
    response=public.commit_business_changes(changes,version,gen_random_uuid()); version=(response->>'revision')::bigint;
    if not exists(select 1 from public.viajes_proveedor where id=employee_id||'-viaje' and pagado_chofer=payment_id)
      or not exists(select 1 from public.pagos_chofer where id=payment_id and neto=25500) then raise exception 'valid_payment_not_saved'; end if;
    steps=steps||jsonb_build_array(jsonb_build_object('case','driver_payment_and_concepts','status','pass'));

    for item in select * from (values (14000),(0)) amounts(neto) loop
      set constraints all deferred;
      response=public.commit_business_changes(jsonb_build_object('liquidaciones_sueldo',jsonb_build_object(
        'upsert',jsonb_build_array(jsonb_build_object('id',employee_id||'-salary-'||item.neto,'empleado_id',employee_id,'bruto',15000,'adelantos',15000-item.neto,'neto',item.neto)),
        'delete','[]'::jsonb)),version,gen_random_uuid()); version=(response->>'revision')::bigint;
      if not exists(select 1 from public.liquidaciones_sueldo where id=employee_id||'-salary-'||item.neto and neto=item.neto) then raise exception 'valid_salary_not_saved'; end if;
      steps=steps||jsonb_build_array(jsonb_build_object('case','salary_net_'||item.neto,'status','pass'));
    end loop;
    result=jsonb_build_object('status','pass','steps',steps);
    raise exception using errcode='P0001',message='QA_EXPECTED_ROLLBACK';
  exception when others then
    if sqlstate<>'P0001' or sqlerrm<>'QA_EXPECTED_ROLLBACK' then
      result=jsonb_build_object('status','fail','code',sqlstate,'error',sqlerrm,'steps',steps);
    end if;
  end;
  result=result||jsonb_build_object('rolledBack',(select revision=before_revision from public.business_revision where id));
  perform set_config('qa.payroll_integrity',result::text,false);
end;
$qa$;
select current_setting('qa.payroll_integrity')::jsonb as test_result;
