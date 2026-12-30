-- P0 (23/11/2026): anulaciones auditadas de adelantos de sueldo y pagos a proveedores.
-- Correr SOLO contra una base descartable con scripts/test-security-sql.mjs; todo se revierte al final.
-- Cubre: permisos (solo Dueño y Administrador general), motivo obligatorio, sellado del usuario/fecha por el
-- servidor, doble anulación, contra-asientos, cheques propios y endosados, integridad de saldos/liquidaciones
-- y atomicidad (un rechazo no deja rastro).

create or replace function pg_temp.try_op(op text,changes jsonb,ctx jsonb default '{}') returns jsonb language plpgsql as $$
declare rev bigint;
begin
 select revision into rev from public.business_revision where id;
 perform public.commit_business_operation(op,changes,rev,gen_random_uuid(),ctx);
 return jsonb_build_object('ok',true);
exception when others then
 return jsonb_build_object('ok',false,'state',sqlstate,'msg',sqlerrm);
end $$;

create or replace function pg_temp.expect_ok(label text,r jsonb) returns void language plpgsql as $$
begin
 if not (r->>'ok')::boolean then raise exception 'EXPECTED_OK(%): % %',label,r->>'state',r->>'msg';end if;
end $$;

create or replace function pg_temp.expect_fail(label text,r jsonb,state text,msg_like text) returns void language plpgsql as $$
begin
 if (r->>'ok')::boolean then raise exception 'EXPECTED_FAIL(%): la operación se aceptó',label;end if;
 if r->>'state'<>state or r->>'msg' not like msg_like then raise exception 'EXPECTED_FAIL(%): se esperaba % / % y llegó % / %',label,state,msg_like,r->>'state',r->>'msg';end if;
end $$;

create or replace function pg_temp.rows(model text,items jsonb) returns jsonb language sql as $$
 select jsonb_build_object(model,jsonb_build_object('upsert',items,'delete','[]'::jsonb))
$$;

do $qa$
declare
  owner_id uuid;
  admin_id uuid='00000000-0000-0000-0000-0000000000a6';
  cashier_id uuid='00000000-0000-0000-0000-000000000002';
  branch text='qa-void-'||substr(gen_random_uuid()::text,1,8);
  sess text;
  emp text='qa-void-emp-'||substr(gen_random_uuid()::text,1,8);
  prov text='qa-void-prov-'||substr(gen_random_uuid()::text,1,8);
  before_revision bigint;
  r jsonb;
  steps jsonb='[]';
  result jsonb;
  adv jsonb;
  n integer;
  saldo numeric;
  bal_before numeric;
begin
  select revision into before_revision from public.business_revision where id;
  select id into owner_id from public.perfiles where rol_id='dueno' and activo limit 1;
  if owner_id is null then raise exception 'missing_owner';end if;
  begin
    -- ===== Fixtures de confianza (sin identidad de aplicación) =====
    perform set_config('request.jwt.claim.sub','',true);
    insert into auth.users(id,email) values(admin_id,'admin-general@qa.invalid') on conflict do nothing;
    insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values(admin_id,'Admin general QA','admin-general@qa.invalid','admin_general',true,true);
    insert into public.sucursales(id,nombre,activa) values(branch,'Sucursal QA anulaciones',true);
    sess='["pos","'||branch||'"]';
    insert into public.cajas(id,abierta,usuario,fecha_apertura,hora_apertura,monto_inicial,turno,canal,sucursal) values(sess,true,'Cajera QA',current_date,'08:00',1000,'mañana','pos',branch)
      on conflict(id) do update set abierta=true,monto_inicial=1000;
    insert into public.caja_movimientos(id,tipo,descripcion,monto,hora,medio_pago,caja_id,orden,usuario,metadata) values('qa-void-ap','apertura','Apertura',1000,'08:00','Efectivo',sess,1,'Cajera QA','{}');
    insert into public.empleados(id,nombre,puesto,sucursal,activo) values(emp,'QA anulación adelanto','Peon',branch,true);
    insert into public.proveedores(id,nombre) values(prov,'QA anulación pago');
    -- Adelanto A1 con su egreso de caja vinculado; A2 sin caja; A3 ya descontado.
    insert into public.movimientos_manuales(id,caja,tipo,sucursal,monto,descripcion,fecha,hora,usuario,categoria) values('qa-void-mm1','pos','egreso',branch,1000,'Adelanto de sueldo · QA',current_date,'09:00','Cajera QA','Sueldos');
    insert into public.caja_movimientos(id,tipo,descripcion,monto,hora,medio_pago,caja_id,orden,usuario,metadata) values('qa-void-cm1','egreso','Adelanto de sueldo · QA',1000,'09:00','Efectivo',sess,2,'Cajera QA',jsonb_build_object('manualId','qa-void-mm1'));
    insert into public.adelantos_sueldo(id,empleado_id,fecha,monto,observacion,usuario,metadata) values
      ('qa-void-a1',emp,current_date,1000,'con caja','Cajera QA',jsonb_build_object('manualId','qa-void-mm1')),
      ('qa-void-a2',emp,current_date,500,'sin caja','Cajera QA','{}'),
      ('qa-void-a3',emp,current_date,300,'descontado','Cajera QA',jsonb_build_object('descontadoEn','qa-liq-x')),
      ('qa-void-a4',emp,current_date,200,'otro','Cajera QA','{}');

    -- ===== A) Adelantos =====
    adv=(select to_jsonb(a) from public.adelantos_sueldo a where id='qa-void-a1');
    -- A1. Quien no es Dueño ni Administrador general no puede anular (aunque pueda registrar adelantos).
    perform set_config('request.jwt.claim.sub',cashier_id::text,true);
    r=pg_temp.try_op('payroll.advance.void',pg_temp.rows('adelantos_sueldo',jsonb_build_array(adv||jsonb_build_object('metadata',adv->'metadata'||jsonb_build_object('anulado',jsonb_build_object('motivo','intento'))))),jsonb_build_object('reason','Motivo de prueba'));
    perform pg_temp.expect_fail('A1 sin autoridad',r,'42501','%Dueño%');
    steps=steps||jsonb_build_array('A1');

    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    -- A2. Motivo obligatorio.
    r=pg_temp.try_op('payroll.advance.void',pg_temp.rows('adelantos_sueldo',jsonb_build_array(adv||jsonb_build_object('metadata',adv->'metadata'||jsonb_build_object('anulado',jsonb_build_object('motivo','x'))))),jsonb_build_object('reason','  '));
    perform pg_temp.expect_fail('A2 sin motivo',r,'22023','%motivo%');
    steps=steps||jsonb_build_array('A2');

    -- A3. Anular un adelanto con caja SIN su contra-asiento se rechaza: la caja quedaría descuadrada.
    r=pg_temp.try_op('payroll.advance.void',pg_temp.rows('adelantos_sueldo',jsonb_build_array(adv||jsonb_build_object('metadata',adv->'metadata'||jsonb_build_object('anulado',jsonb_build_object('motivo','x'))))),jsonb_build_object('reason','Se cargó dos veces'));
    perform pg_temp.expect_fail('A3 sin contra-asiento',r,'42501','%contra-asiento%');
    if (select metadata ? 'anulado' from public.adelantos_sueldo where id='qa-void-a1') then raise exception 'A3_not_atomic';end if;
    steps=steps||jsonb_build_array('A3');

    -- A4. Contra-asiento con importe distinto: rechazado y atómico.
    r=pg_temp.try_op('payroll.advance.void',
      pg_temp.rows('adelantos_sueldo',jsonb_build_array(adv||jsonb_build_object('metadata',adv->'metadata'||jsonb_build_object('anulado',jsonb_build_object('motivo','x')))))
      ||pg_temp.rows('movimientos_manuales',jsonb_build_array(jsonb_build_object('id','qa-void-mm1-r','caja','pos','tipo','ingreso','sucursal',branch,'monto',999,'descripcion','Anulación adelanto','fecha',current_date,'hora','10:00','usuario','x','categoria','Sueldos','metadata',jsonb_build_object('reversoDe','qa-void-mm1'))))
      ||pg_temp.rows('caja_movimientos',jsonb_build_array(jsonb_build_object('id','qa-void-cm1-r','tipo','ingreso','descripcion','Anulación adelanto','monto',999,'hora','10:00','medio_pago','Efectivo','caja_id',sess,'orden',3,'usuario','x','metadata',jsonb_build_object('manualId','qa-void-mm1-r')))),
      jsonb_build_object('reason','Se cargó dos veces'));
    perform pg_temp.expect_fail('A4 importe distinto',r,'42501','%');
    if exists(select 1 from public.movimientos_manuales where id='qa-void-mm1-r') or (select metadata ? 'anulado' from public.adelantos_sueldo where id='qa-void-a1') then raise exception 'A4_not_atomic';end if;
    steps=steps||jsonb_build_array('A4');

    -- A5. El adelanto original no se reescribe: no se puede aprovechar la operación para cambiar el monto.
    r=pg_temp.try_op('payroll.advance.void',pg_temp.rows('adelantos_sueldo',jsonb_build_array((adv||jsonb_build_object('monto',1))||jsonb_build_object('metadata',adv->'metadata'||jsonb_build_object('anulado',jsonb_build_object('motivo','x'))))),jsonb_build_object('reason','Motivo válido'));
    perform pg_temp.expect_fail('A5 reescribir monto',r,'42501','%no se reescribe%');
    steps=steps||jsonb_build_array('A5');

    -- A6. Anulación correcta (Dueño): el servidor sella usuario/fecha aunque el cliente mienta; el contra-asiento compensa.
    r=pg_temp.try_op('payroll.advance.void',
      pg_temp.rows('adelantos_sueldo',jsonb_build_array(adv||jsonb_build_object('metadata',adv->'metadata'||jsonb_build_object('anulado',jsonb_build_object('motivo','x','por','Otra persona','en','2020-01-01')))))
      ||pg_temp.rows('movimientos_manuales',jsonb_build_array(jsonb_build_object('id','qa-void-mm1-r','caja','pos','tipo','ingreso','sucursal',branch,'monto',1000,'descripcion','Anulación adelanto','fecha',current_date,'hora','10:00','usuario','x','categoria','Sueldos','metadata',jsonb_build_object('reversoDe','qa-void-mm1'))))
      ||pg_temp.rows('caja_movimientos',jsonb_build_array(jsonb_build_object('id','qa-void-cm1-r','tipo','ingreso','descripcion','Anulación adelanto','monto',1000,'hora','10:00','medio_pago','Efectivo','caja_id',sess,'orden',3,'usuario','x','metadata',jsonb_build_object('manualId','qa-void-mm1-r')))),
      jsonb_build_object('reason','Se cargó dos veces'));
    perform pg_temp.expect_ok('A6 anulación con caja',r);
    select to_jsonb(a) into adv from public.adelantos_sueldo a where id='qa-void-a1';
    if adv->'metadata'->'anulado'->>'motivo'<>'Se cargó dos veces' or adv->'metadata'->'anulado'->>'por' is null or adv->'metadata'->'anulado'->>'por'='Otra persona'
       or adv->'metadata'->'anulado'->>'porId'<>owner_id::text or (adv->'metadata'->'anulado'->>'en')::timestamptz<now()-interval '1 minute' then raise exception 'A6_stamp_not_server_side: %',adv->'metadata';end if;
    if (adv->>'monto')::numeric<>1000 or (adv->>'empleado_id')<>emp then raise exception 'A6_original_modified';end if;
    -- Conservación del original y caja neta en cero.
    if (select monto from public.movimientos_manuales where id='qa-void-mm1')<>1000 or (select tipo from public.movimientos_manuales where id='qa-void-mm1')<>'egreso' then raise exception 'A6_original_cash_modified';end if;
    select coalesce(sum(case when tipo='egreso' then -monto else monto end),0) into saldo from public.caja_movimientos where caja_id=sess and tipo in('egreso','ingreso');
    if saldo<>0 then raise exception 'A6_cash_not_net_zero: %',saldo;end if;
    steps=steps||jsonb_build_array('A6');

    -- A7. Doble anulación: rechazada y sin rastro.
    adv=(select to_jsonb(a) from public.adelantos_sueldo a where id='qa-void-a1');
    r=pg_temp.try_op('payroll.advance.void',pg_temp.rows('adelantos_sueldo',jsonb_build_array(adv||jsonb_build_object('metadata',adv->'metadata'||jsonb_build_object('anulado',jsonb_build_object('motivo','otra vez'))))),jsonb_build_object('reason','Otra vez'));
    perform pg_temp.expect_fail('A7 doble anulación',r,'23505','%ya está anulado%');
    steps=steps||jsonb_build_array('A7');

    -- A8. Un adelanto ya descontado en una liquidación no se anula.
    adv=(select to_jsonb(a) from public.adelantos_sueldo a where id='qa-void-a3');
    r=pg_temp.try_op('payroll.advance.void',pg_temp.rows('adelantos_sueldo',jsonb_build_array(adv||jsonb_build_object('metadata',adv->'metadata'||jsonb_build_object('anulado',jsonb_build_object('motivo','x'))))),jsonb_build_object('reason','Motivo válido'));
    perform pg_temp.expect_fail('A8 descontado',r,'42501','%descont%');
    steps=steps||jsonb_build_array('A8');

    -- A9. Administrador general sí puede (adelanto sin caja: no admite movimientos de caja).
    perform set_config('request.jwt.claim.sub',admin_id::text,true);
    adv=(select to_jsonb(a) from public.adelantos_sueldo a where id='qa-void-a2');
    r=pg_temp.try_op('payroll.advance.void',pg_temp.rows('adelantos_sueldo',jsonb_build_array(adv||jsonb_build_object('metadata',adv->'metadata'||jsonb_build_object('anulado',jsonb_build_object('motivo','x'))))),jsonb_build_object('reason','Error de tipeo'));
    perform pg_temp.expect_ok('A9 admin general',r);
    if (select metadata->'anulado'->>'porId' from public.adelantos_sueldo where id='qa-void-a2')<>admin_id::text then raise exception 'A9_actor';end if;
    steps=steps||jsonb_build_array('A9');

    -- A10. Integridad de la liquidación: el adelanto anulado NO se descuenta; el vigente sí.
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    r=pg_temp.try_op('payroll.pay',pg_temp.rows('liquidaciones_sueldo',jsonb_build_array(jsonb_build_object('id','qa-void-liq','empleado_id',emp,'fecha',current_date,'semana_desde',current_date-2,'semana_hasta',current_date+3,'jornadas',0,'bruto',0,'adelantos',200,'neto',0,'usuario','x'))));
    perform pg_temp.expect_fail('A10 el adelanto vigente sí cuenta',r,'42501','%El sueldo debe coincidir%');
    -- Anulamos también A4 (200, vigente) y recién ahí una liquidación en cero es coherente.
    adv=(select to_jsonb(a) from public.adelantos_sueldo a where id='qa-void-a4');
    perform pg_temp.expect_ok('A10 anular a4',pg_temp.try_op('payroll.advance.void',pg_temp.rows('adelantos_sueldo',jsonb_build_array(adv||jsonb_build_object('metadata',adv->'metadata'||jsonb_build_object('anulado',jsonb_build_object('motivo','x'))))),jsonb_build_object('reason','Error de carga')));
    -- A3 sigue "descontado" en otra liquidación (qa-liq-x): se excluye por descontadoEn; el resto está anulado.
    r=pg_temp.try_op('payroll.pay',pg_temp.rows('liquidaciones_sueldo',jsonb_build_array(jsonb_build_object('id','qa-void-liq','empleado_id',emp,'fecha',current_date,'semana_desde',current_date-2,'semana_hasta',current_date+3,'jornadas',0,'bruto',0,'adelantos',0,'neto',0,'usuario','x'))));
    perform pg_temp.expect_ok('A10 liquidación sin anulados',r);
    steps=steps||jsonb_build_array('A10');

    -- ===== B) Pagos a proveedores =====
    perform pg_temp.expect_ok('B0 factura',pg_temp.try_op('provider.record',pg_temp.rows('movimientos_proveedor',jsonb_build_array(
      jsonb_build_object('id',prov||'-f','proveedor_id',prov,'tipo','factura','fecha',current_date,'neto',2000,'iva',420,'total',2420,'sucursal',branch,'detalle','QA factura')))));
    perform pg_temp.expect_ok('B0 pago transferencia',pg_temp.try_op('provider.pay',pg_temp.rows('movimientos_proveedor',jsonb_build_array(
      jsonb_build_object('id',prov||'-p1','proveedor_id',prov,'tipo','pago','fecha',current_date,'total',1000,'medio','Transferencia','sucursal',branch,'comprobante','OP-QA1')))));
    select sum(case when tipo in('factura','reverso_pago') then total else -total end) into bal_before from public.movimientos_proveedor where proveedor_id=prov;
    if bal_before<>1420 then raise exception 'B0_saldo_inicial: %',bal_before;end if;

    -- B1. Sin autoridad: rechazado.
    perform set_config('request.jwt.claim.sub',cashier_id::text,true);
    r=pg_temp.try_op('provider.void_payment',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-p1-r','proveedor_id',prov,'tipo','reverso_pago','fecha',current_date,'total',1000,'medio','Transferencia','sucursal',branch,'metadata',jsonb_build_object('anulaPagoId',prov||'-p1')))),jsonb_build_object('reason','Motivo válido','paymentId',prov||'-p1'));
    perform pg_temp.expect_fail('B1 sin autoridad',r,'42501','%Dueño%');
    perform set_config('request.jwt.claim.sub',owner_id::text,true);

    -- B2. Un contra-asiento no puede fabricarse con otra operación (ni siquiera la de pagos).
    r=pg_temp.try_op('provider.pay',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-p1-x','proveedor_id',prov,'tipo','reverso_pago','fecha',current_date,'total',1000,'medio','Transferencia','sucursal',branch,'metadata',jsonb_build_object('anulaPagoId',prov||'-p1')))),jsonb_build_object('sobrepagoConfirmado',true));
    perform pg_temp.expect_fail('B2 otra operación',r,'42501','%');
    steps=steps||jsonb_build_array('B2');

    -- B3. Motivo obligatorio; importe distinto del pago; pago inexistente o que no es pago.
    r=pg_temp.try_op('provider.void_payment',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-p1-r','proveedor_id',prov,'tipo','reverso_pago','fecha',current_date,'total',1000,'medio','Transferencia','sucursal',branch,'metadata',jsonb_build_object('anulaPagoId',prov||'-p1')))),jsonb_build_object('reason','','paymentId',prov||'-p1'));
    perform pg_temp.expect_fail('B3 sin motivo',r,'22023','%motivo%');
    r=pg_temp.try_op('provider.void_payment',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-p1-r','proveedor_id',prov,'tipo','reverso_pago','fecha',current_date,'total',900,'medio','Transferencia','sucursal',branch,'metadata',jsonb_build_object('anulaPagoId',prov||'-p1')))),jsonb_build_object('reason','Motivo válido','paymentId',prov||'-p1'));
    perform pg_temp.expect_fail('B3 importe distinto',r,'42501','%compensar exactamente%');
    r=pg_temp.try_op('provider.void_payment',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-f-r','proveedor_id',prov,'tipo','reverso_pago','fecha',current_date,'total',2420,'sucursal',branch,'metadata',jsonb_build_object('anulaPagoId',prov||'-f')))),jsonb_build_object('reason','Motivo válido','paymentId',prov||'-f'));
    perform pg_temp.expect_fail('B3 no es un pago',r,'42501','%anula un pago%');
    steps=steps||jsonb_build_array('B3');

    -- B4. Anulación correcta: el saldo vuelve a lo que era antes del pago; el pago original queda intacto.
    r=pg_temp.try_op('provider.void_payment',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-p1-r','proveedor_id',prov,'tipo','reverso_pago','fecha',current_date,'total',1000,'medio','Transferencia','sucursal',branch,'comprobante','ANUL-OP-QA1','metadata',jsonb_build_object('anulaPagoId',prov||'-p1'),'usuario','Otra persona','detalle','falso'))),jsonb_build_object('reason','Se pagó al proveedor equivocado','paymentId',prov||'-p1'));
    perform pg_temp.expect_ok('B4 anulación',r);
    select sum(case when tipo in('factura','reverso_pago') then total else -total end) into saldo from public.movimientos_proveedor where proveedor_id=prov;
    if saldo<>2420 then raise exception 'B4_saldo: %',saldo;end if;
    if (select total from public.movimientos_proveedor where id=prov||'-p1')<>1000 or (select tipo from public.movimientos_proveedor where id=prov||'-p1')<>'pago' then raise exception 'B4_original_modified';end if;
    if (select metadata->>'motivoAnulacion' from public.movimientos_proveedor where id=prov||'-p1-r')<>'Se pagó al proveedor equivocado'
       or (select usuario from public.movimientos_proveedor where id=prov||'-p1-r')='Otra persona'
       or (select metadata->>'anuladoPorId' from public.movimientos_proveedor where id=prov||'-p1-r')<>owner_id::text then raise exception 'B4_stamp_not_server_side: %',(select to_jsonb(m) from public.movimientos_proveedor m where id=prov||'-p1-r');end if;
    steps=steps||jsonb_build_array('B4');

    -- B5. Doble anulación del mismo pago (aun con otro id): rechazada y sin rastro.
    r=pg_temp.try_op('provider.void_payment',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-p1-r2','proveedor_id',prov,'tipo','reverso_pago','fecha',current_date,'total',1000,'medio','Transferencia','sucursal',branch,'metadata',jsonb_build_object('anulaPagoId',prov||'-p1')))),jsonb_build_object('reason','Otra vez','paymentId',prov||'-p1'));
    perform pg_temp.expect_fail('B5 doble anulación',r,'23505','%ya está anulado%');
    if exists(select 1 from public.movimientos_proveedor where id=prov||'-p1-r2') then raise exception 'B5_not_atomic';end if;
    steps=steps||jsonb_build_array('B5');

    -- B6. Cheque propio emitido: se anula junto con el pago; sin tocar el cheque se rechaza.
    perform set_config('request.jwt.claim.sub','',true);
    insert into public.cheques(id,tipo,numero,banco,monto,estado,proveedor_id,sucursal,origen,historial) values(prov||'-ch1','propio','9001','Banco QA',500,'emitido',prov,branch,'Pago a QA','[]');
    perform set_config('request.jwt.claim.sub','',true);
    insert into public.movimientos_proveedor(id,proveedor_id,tipo,fecha,comprobante,total,medio,cheque_id,usuario) values(prov||'-p2',prov,'pago',current_date,'OP-QA2',500,'Cheque propio',prov||'-ch1','Cajera QA');
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    r=pg_temp.try_op('provider.void_payment',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-p2-r','proveedor_id',prov,'tipo','reverso_pago','fecha',current_date,'total',500,'medio','Cheque propio','cheque_id',prov||'-ch1','sucursal',branch,'metadata',jsonb_build_object('anulaPagoId',prov||'-p2')))),jsonb_build_object('reason','Cheque mal emitido','paymentId',prov||'-p2'));
    perform pg_temp.expect_fail('B6 sin anular el cheque',r,'42501','%cheque%');
    if exists(select 1 from public.movimientos_proveedor where id=prov||'-p2-r') then raise exception 'B6_not_atomic: el contra-asiento quedó aplicado sin su cheque';end if;
    r=pg_temp.try_op('provider.void_payment',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-p2-r','proveedor_id',prov,'tipo','reverso_pago','fecha',current_date,'total',500,'medio','Cheque propio','cheque_id',prov||'-ch1','sucursal',branch,'metadata',jsonb_build_object('anulaPagoId',prov||'-p2'))))
      ||pg_temp.rows('cheques',jsonb_build_array((select to_jsonb(c) from public.cheques c where id=prov||'-ch1')||jsonb_build_object('estado','anulado'))),jsonb_build_object('reason','Cheque mal emitido','paymentId',prov||'-p2'));
    perform pg_temp.expect_ok('B6 cheque propio',r);
    if (select estado from public.cheques where id=prov||'-ch1')<>'anulado' then raise exception 'B6_cheque_state';end if;
    steps=steps||jsonb_build_array('B6');

    -- B7. Cheque propio ya debitado: el dinero salió del banco; no se anula el pago.
    perform set_config('request.jwt.claim.sub','',true);
    insert into public.cheques(id,tipo,numero,banco,monto,estado,proveedor_id,sucursal,origen,historial) values(prov||'-ch2','propio','9002','Banco QA',300,'debitado',prov,branch,'Pago a QA','[]');
    perform set_config('request.jwt.claim.sub','',true);
    insert into public.movimientos_proveedor(id,proveedor_id,tipo,fecha,comprobante,total,medio,cheque_id,usuario) values(prov||'-p3',prov,'pago',current_date,'OP-QA3',300,'Cheque propio',prov||'-ch2','Cajera QA');
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    r=pg_temp.try_op('provider.void_payment',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-p3-r','proveedor_id',prov,'tipo','reverso_pago','fecha',current_date,'total',300,'medio','Cheque propio','cheque_id',prov||'-ch2','sucursal',branch,'metadata',jsonb_build_object('anulaPagoId',prov||'-p3'))))
      ||pg_temp.rows('cheques',jsonb_build_array((select to_jsonb(c) from public.cheques c where id=prov||'-ch2')||jsonb_build_object('estado','anulado'))),jsonb_build_object('reason','Motivo válido','paymentId',prov||'-p3'));
    -- Lo frena antes la regla de estados del cheque (debitado es final); la validación propia queda como segunda barrera.
    perform pg_temp.expect_fail('B7 cheque debitado',r,'P0001','%debitado%');
    steps=steps||jsonb_build_array('B7');

    -- B8. Cheque de terceros endosado: vuelve a la cartera. Sin devolverlo se rechaza; el resto de sus datos no cambia.
    perform set_config('request.jwt.claim.sub','',true);
    insert into public.cheques(id,tipo,numero,banco,monto,estado,endosado_a,sucursal,origen,historial) values(prov||'-ch3','tercero','7001','Banco Tercero',700,'endosado',prov,branch,'Cobro QA','[]');
    perform set_config('request.jwt.claim.sub','',true);
    insert into public.movimientos_proveedor(id,proveedor_id,tipo,fecha,comprobante,total,medio,cheque_id,usuario) values(prov||'-p4',prov,'pago',current_date,'OP-QA4',700,'Cheque de tercero (endoso)',prov||'-ch3','Cajera QA');
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    r=pg_temp.try_op('provider.void_payment',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-p4-r','proveedor_id',prov,'tipo','reverso_pago','fecha',current_date,'total',700,'medio','Cheque de tercero (endoso)','cheque_id',prov||'-ch3','sucursal',branch,'metadata',jsonb_build_object('anulaPagoId',prov||'-p4')))),jsonb_build_object('reason','Endoso a otro proveedor','paymentId',prov||'-p4'));
    perform pg_temp.expect_fail('B8 sin devolver el cheque',r,'42501','%cheque%');
    if exists(select 1 from public.movimientos_proveedor where id=prov||'-p4-r') or (select estado from public.cheques where id=prov||'-ch3')<>'endosado' then raise exception 'B8_not_atomic';end if;
    r=pg_temp.try_op('provider.void_payment',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-p4-r','proveedor_id',prov,'tipo','reverso_pago','fecha',current_date,'total',700,'medio','Cheque de tercero (endoso)','cheque_id',prov||'-ch3','sucursal',branch,'metadata',jsonb_build_object('anulaPagoId',prov||'-p4'))))
      ||pg_temp.rows('cheques',jsonb_build_array((select to_jsonb(c) from public.cheques c where id=prov||'-ch3')||jsonb_build_object('estado','en_cartera','monto',1))),jsonb_build_object('reason','Endoso a otro proveedor','paymentId',prov||'-p4'));
    perform pg_temp.expect_fail('B8 no se cambia el importe del cheque',r,'42501','%');
    r=pg_temp.try_op('provider.void_payment',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-p4-r','proveedor_id',prov,'tipo','reverso_pago','fecha',current_date,'total',700,'medio','Cheque de tercero (endoso)','cheque_id',prov||'-ch3','sucursal',branch,'metadata',jsonb_build_object('anulaPagoId',prov||'-p4'))))
      ||pg_temp.rows('cheques',jsonb_build_array((select to_jsonb(c) from public.cheques c where id=prov||'-ch3')||jsonb_build_object('estado','en_cartera','endosado_a',null))),jsonb_build_object('reason','Endoso a otro proveedor','paymentId',prov||'-p4'));
    perform pg_temp.expect_ok('B8 cheque endosado',r);
    if (select estado from public.cheques where id=prov||'-ch3')<>'en_cartera' or (select endosado_a from public.cheques where id=prov||'-ch3') is not null then raise exception 'B8_cheque_state';end if;
    steps=steps||jsonb_build_array('B8');

    -- B9. Un cheque endosado NO puede volver a cartera por ninguna otra vía (la relajación es solo de esta operación).
    perform set_config('request.jwt.claim.sub','',true);
    insert into public.cheques(id,tipo,numero,banco,monto,estado,endosado_a,sucursal,origen,historial) values(prov||'-ch4','tercero','7002','Banco Tercero',100,'endosado',prov,branch,'Cobro QA','[]');
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    r=pg_temp.try_op('cheque.manage',pg_temp.rows('cheques',jsonb_build_array((select to_jsonb(c) from public.cheques c where id=prov||'-ch4')||jsonb_build_object('estado','en_cartera'))));
    perform pg_temp.expect_fail('B9 transición cerrada fuera de la anulación',r,'P0001','%no puede pasar%');
    steps=steps||jsonb_build_array('B9');

    -- B10. Sobrepago: el reverso suma deuda, así que un pago posterior se mide contra el saldo real.
    perform pg_temp.expect_fail('B10 sobrepago sin confirmar',pg_temp.try_op('provider.pay',pg_temp.rows('movimientos_proveedor',jsonb_build_array(
      jsonb_build_object('id',prov||'-p9','proveedor_id',prov,'tipo','pago','fecha',current_date,'total',9000,'medio','Transferencia','sucursal',branch)))),'22023','El pago supera la deuda%');
    steps=steps||jsonb_build_array('B10');

    -- ===== C) Registros históricos fuera de tope (como los de la auditoría QA) =====
    -- Se reproduce "ya existía antes de la restricción": se la quita, se inserta, se vuelve a agregar NOT VALID.
    perform set_config('request.jwt.claim.sub','',true);
    alter table public.adelantos_sueldo drop constraint adelantos_sueldo_monto_razonable;
    alter table public.movimientos_proveedor drop constraint movimientos_proveedor_pago_razonable;
    insert into public.adelantos_sueldo(id,empleado_id,fecha,monto,observacion,usuario,metadata) values('qa-void-big',emp,current_date,99999999,'histórico','TESTEO','{}');
    insert into public.movimientos_proveedor(id,proveedor_id,tipo,fecha,comprobante,total,medio,usuario) values(prov||'-big',prov,'pago',current_date,'OP-BIG',99999999,'Transferencia','TESTEO');
    alter table public.adelantos_sueldo add constraint adelantos_sueldo_monto_razonable check (monto>0 and (monto<=50000000 or metadata ? 'anulado')) not valid;
    alter table public.movimientos_proveedor add constraint movimientos_proveedor_pago_razonable check (tipo<>'pago' or (total>0 and total<=50000000)) not valid;
    perform set_config('request.jwt.claim.sub',owner_id::text,true);
    adv=(select to_jsonb(a) from public.adelantos_sueldo a where id='qa-void-big');
    -- C1. Aunque su monto supera el tope, se puede anular (queda exento por estar anulado)...
    r=pg_temp.try_op('payroll.advance.void',pg_temp.rows('adelantos_sueldo',jsonb_build_array(adv||jsonb_build_object('metadata',adv->'metadata'||jsonb_build_object('anulado',jsonb_build_object('motivo','x'))))),jsonb_build_object('reason','Importe cargado por error'));
    perform pg_temp.expect_ok('C1 anular adelanto fuera de tope',r);
    -- C2. ...pero otro adelanto nuevo fuera de tope sigue rechazado.
    r=pg_temp.try_op('payroll.advance',pg_temp.rows('adelantos_sueldo',jsonb_build_array(jsonb_build_object('id','qa-void-big2','empleado_id',emp,'fecha',current_date,'monto',99999999))));
    perform pg_temp.expect_fail('C2 adelanto nuevo fuera de tope',r,'23514','%adelantos_sueldo_monto_razonable%');
    -- C3. Anular un pago histórico fuera de tope: el reverso lleva el mismo importe y se acepta.
    r=pg_temp.try_op('provider.void_payment',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-big-r','proveedor_id',prov,'tipo','reverso_pago','fecha',current_date,'total',99999999,'medio','Transferencia','sucursal',branch,'metadata',jsonb_build_object('anulaPagoId',prov||'-big')))),jsonb_build_object('reason','Pago cargado por error','paymentId',prov||'-big'));
    perform pg_temp.expect_ok('C3 anular pago fuera de tope',r);
    -- C4. Un pago nuevo fuera de tope sigue rechazado.
    r=pg_temp.try_op('provider.pay',pg_temp.rows('movimientos_proveedor',jsonb_build_array(jsonb_build_object('id',prov||'-big2','proveedor_id',prov,'tipo','pago','fecha',current_date,'total',99999999,'medio','Transferencia','sucursal',branch))),jsonb_build_object('sobrepagoConfirmado',true));
    perform pg_temp.expect_fail('C4 pago nuevo fuera de tope',r,'23514','%movimientos_proveedor_pago_razonable%');
    steps=steps||jsonb_build_array('C1-C4');

    result=jsonb_build_object('status','pass','steps',steps);
    raise exception using errcode='P0001',message='QA_EXPECTED_ROLLBACK';
  exception when others then
    if sqlstate<>'P0001' or sqlerrm<>'QA_EXPECTED_ROLLBACK' then
      result=jsonb_build_object('status','fail','code',sqlstate,'error',sqlerrm,'steps',steps);
    end if;
  end;
  result=result||jsonb_build_object('rolledBack',(select revision=before_revision from public.business_revision where id));
  if result->>'status'<>'pass' or (result->>'rolledBack')<>'true' then raise exception 'P0_ANULACIONES_FAIL: %',result;end if;
  perform set_config('qa.p0_anulaciones',result::text,false);
end;
$qa$;
select current_setting('qa.p0_anulaciones')::jsonb as test_result;
