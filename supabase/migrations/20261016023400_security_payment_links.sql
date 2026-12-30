
-- Receipts are evidence of a specific cash ledger entry, never editable balances.
create or replace function business_internal.validate_payment_links(operation text) returns void
language plpgsql security definer set search_path='' as $$
declare r record;t text;s jsonb;p jsonb;m jsonb;o jsonb;client_id text;parent_id text;
 amount numeric;paid numeric;expected_value numeric;balance numeric;limit_value numeric;medium text;parent_col text;parent_table text;cash_ids text[];cc record;
begin
 for r in select * from business_internal.changed_records('movimientos_caja') loop
  m=r.after_value;if m is null then continue;end if;
  medium=m->>'medio_pago';amount=(m->>'monto')::numeric;
  if r.before_value is null then
   if amount<=0 or not business_internal.finite_amount(amount) then raise exception 'El cobro debe ser positivo y finito.' using errcode='22023';end if;
   if medium not in('Efectivo','Transferencia','Billetera virtual / QR','Tarjeta','Cheque','Cuenta corriente','Saldo a favor','Nota de crédito') then raise exception 'Medio de pago inválido.' using errcode='22023';end if;
   if medium in('Transferencia','Billetera virtual / QR') and m->>'acreditacion' is distinct from 'pendiente' then raise exception 'Una transferencia nueva se registra pendiente de verificación.' using errcode='42501';end if;
   if medium not in('Transferencia','Billetera virtual / QR') and coalesce(m->>'acreditacion','')<>'' then raise exception 'El medio no admite acreditación.' using errcode='22023';end if;
   if coalesce(m->'metadata','{}') ?| array['verificadoPor','verificadoPorId','verificadoEn','fechaVerificacion','horaVerificacion'] then raise exception 'La identidad de verificación la registra el servidor.' using errcode='42501';end if;
   if m->>'tipo'='venta' then
    select to_jsonb(v) into s from public.ventas v where numero=(m->>'pedido_numero')::bigint;
    -- An acopio payment remains linked to its original purchase.
    if operation='acopio.collect' then
     select x.after_value into p from business_internal.changed_records('acopios') x where x.after_value->>'pedido_numero'=m->>'pedido_numero' limit 1;
     if p is null then select to_jsonb(a) into p from public.acopios a where a.pedido_numero=(m->>'pedido_numero')::bigint and exists(select 1 from business_internal.changed_records('acopio_pagos') x where x.after_value->>'acopio_id'=a.id);end if;
     if p is null then raise exception 'El cobro debe corresponder a un acopio.' using errcode='42501';end if;
     s=p;client_id=s->>'cliente_id';
    else
     if s is null or operation<>'sale.collect' or not exists(select 1 from business_internal.changed_records('ventas') x where x.record_id=s->>'numero') then raise exception 'El cobro exige una venta y su operación de cobro.' using errcode='42501';end if;
     client_id=s->>'cliente_id';
    end if;
   elsif m->>'tipo'='cobro_pedido' then
    select to_jsonb(v) into s from public.pedidos_venta v where numero=(m->>'pedido_venta_numero')::bigint;
    client_id=s->>'cliente_id';
    if s is null or operation not in('order.confirm','order.collect') then raise exception 'Cobro sin pedido autorizado.' using errcode='42501';end if;
   elsif m->>'tipo'='cobro_cc' then
    client_id=m->'metadata'->>'clienteId';select to_jsonb(c) into s from public.clientes c where id=client_id;
    if operation not in('account.collect','sale.collect') or medium in('Cuenta corriente','Saldo a favor','Nota de crédito') then raise exception 'Un pago de cuenta exige un ingreso real.' using errcode='42501';end if;
   else raise exception 'Tipo de cobro inválido.' using errcode='22023';end if;
   if client_id is null or not exists(select 1 from public.clientes where id=client_id) then raise exception 'Falta el cliente del cobro.' using errcode='22023';end if;
   if m->>'tipo'<>'cobro_cc' and (m->>'sucursal' is distinct from s->>'sucursal' or m->>'canal' is distinct from case when m->>'tipo'='cobro_pedido' then 'pedidos' else 'pos' end) then raise exception 'La caja no coincide con el documento.' using errcode='42501';end if;
   if medium in('Cuenta corriente','Saldo a favor') then
    select limite_credito into limit_value from public.clientes where id=client_id;
    select coalesce(sum(case when x.tipo='venta' then x.monto else -x.monto end),0) into balance from public.cuenta_corriente_movimientos x where x.cliente_id=client_id;
    if medium='Cuenta corriente' and (coalesce(limit_value,0)<=0 or (balance>limit_value and not public.business_can('ctaCteLimite'))) then raise exception 'Cuenta corriente no habilitada o límite excedido.' using errcode='42501';end if;
    if medium='Saldo a favor' and balance>0 then raise exception 'El saldo a favor disponible no cubre el pago.' using errcode='22023';end if;
   end if;
   if medium='Nota de crédito' then
    select to_jsonb(n) into p from public.notas_credito n where n.metadata->>'cambioPedido'=m->>'pedido_numero' and n.cliente_id=client_id;
    if p is null or amount>(p->>'total')::numeric or exists(select 1 from public.movimientos_caja x where x.id<>r.record_id and x.medio_pago='Nota de crédito' and x.pedido_numero=(m->>'pedido_numero')::bigint) then raise exception 'Crédito de devolución inválido o ya utilizado.' using errcode='42501';end if;
   end if;
  else
   if operation<>'transfer.verify' or not public.business_can('verificarTransferencias') or medium not in('Transferencia','Billetera virtual / QR') then raise exception 'Cambiar una acreditación exige verificarTransferencias.' using errcode='42501';end if;
  end if;
 end loop;

 foreach t in array array['venta_pagos','pedido_venta_pagos','acopio_pagos'] loop
  parent_col=case t when 'venta_pagos' then 'venta_numero' when 'pedido_venta_pagos' then 'pedido_numero' else 'acopio_id' end;
  parent_table=case t when 'venta_pagos' then 'ventas' when 'pedido_venta_pagos' then 'pedidos_venta' else 'acopios' end;
  for r in select * from business_internal.changed_records(t) loop
   if r.after_value is null then continue;end if;
   p=r.after_value;parent_id=p->>parent_col;s=business_internal.operation_after(parent_table,parent_id);
   if s is null then raise exception 'Recibo sin documento de origen.' using errcode='22023';end if;
   if r.before_value is null then
    if operation not in('sale.collect','order.confirm','order.collect','acopio.collect') then raise exception 'Un recibo exige una operación de cobro.' using errcode='42501';end if;
    if p->>'medio'='Nota de crédito' then
     select to_jsonb(x) into m from public.movimientos_caja x where x.pedido_numero=(s->>'numero')::bigint and x.medio_pago='Nota de crédito';
    else
     m=business_internal.operation_after('movimientos_caja',p->'metadata'->>'movimientoId');
    end if;
    if m is null or business_internal.operation_before('movimientos_caja',m->>'id') is not null or (m->>'monto')::numeric is distinct from (p->>'monto')::numeric or not (p->>'medio'=m->>'medio_pago' or (t='acopio_pagos' and p->>'medio' like (m->>'medio_pago')||' %')) then raise exception 'El recibo y su cobro deben coincidir en importe y medio dentro de la misma operación.' using errcode='42501';end if;
    if t='venta_pagos' and m->>'pedido_numero' is distinct from parent_id or t='pedido_venta_pagos' and m->>'pedido_venta_numero' is distinct from parent_id or t='acopio_pagos' and m->>'pedido_numero' is distinct from s->>'pedido_numero' then raise exception 'El recibo corresponde a otra compra.' using errcode='42501';end if;
    if t='acopio_pagos' then
     select coalesce(sum(monto),0) into paid from public.acopio_pagos where acopio_id=parent_id;
     if paid>(s->>'total_venta')::numeric+0.01 then raise exception 'El pago supera el saldo del acopio.' using errcode='22023';end if;
    end if;
   elsif operation='transfer.verify' then
    if not exists(select 1 from business_internal.changed_records('movimientos_caja') x where x.before_value is not null and
      x.after_value->>'medio_pago'=p->>'medio' and (x.after_value->>'monto')::numeric=(p->>'monto')::numeric and
      (case t when 'pedido_venta_pagos' then x.after_value->>'pedido_venta_numero'=parent_id when 'venta_pagos' then x.after_value->>'pedido_numero'=parent_id else x.after_value->>'pedido_numero'=s->>'pedido_numero' end) and
      x.after_value->>'acreditacion'=coalesce(p->>'acreditacion',p->'metadata'->>'acreditacion')) then raise exception 'El recibo solo refleja una verificación real de su cobro.' using errcode='42501';end if;
   end if;
  end loop;
 end loop;
 -- Exactly one new receipt for each sale/order cash payment; no fabricated or duplicate receipt.
 for r in select * from business_internal.changed_records('movimientos_caja') where before_value is null and after_value->>'tipo' in('venta','cobro_pedido') loop
  if operation='acopio.collect' then t='acopio_pagos';elsif r.after_value->>'tipo'='venta' then t='venta_pagos';else t='pedido_venta_pagos';end if;
  select count(*) into paid from business_internal.changed_records(t) x where x.before_value is null and
   (x.after_value->'metadata'->>'movimientoId'=r.record_id or (r.after_value->>'medio_pago'='Nota de crédito' and x.after_value->>'medio'='Nota de crédito' and x.after_value->>'venta_numero'=r.after_value->>'pedido_numero'));
  if paid<>1 then raise exception 'El cobro necesita exactamente un recibo vinculado.' using errcode='42501';end if;
 end loop;
 -- Account deltas must match actual payments, debit applications or authorized compensation.
 for cc in select distinct after_value->>'cliente_id' id from business_internal.changed_records('cuenta_corriente_movimientos') where after_value is not null loop
  if operation='account.compensate' then
   if exists(select 1 from business_internal.changed_records('cuenta_corriente_movimientos') x where x.after_value->>'cliente_id'=cc.id and (x.after_value->>'tipo'<>'compensacion' or length(trim(coalesce(x.after_value->>'observacion','')))<3)) then raise exception 'La compensación exige concepto y motivo.' using errcode='22023';end if;
   continue;
  end if;
  select coalesce(sum(case when x.after_value->>'tipo'='venta' then (x.after_value->>'monto')::numeric else -(x.after_value->>'monto')::numeric end),0) into amount from business_internal.changed_records('cuenta_corriente_movimientos') x where x.before_value is null and x.after_value->>'cliente_id'=cc.id;
  select coalesce(sum(case when x.after_value->>'tipo'='cobro_cc' then -(x.after_value->>'monto')::numeric else (x.after_value->>'monto')::numeric end),0) into expected_value
   from business_internal.changed_records('movimientos_caja') x where x.before_value is null and
   (x.after_value->'metadata'->>'clienteId'=cc.id or exists(select 1 from public.ventas v where v.numero=(x.after_value->>'pedido_numero')::bigint and v.cliente_id=cc.id) or exists(select 1 from public.pedidos_venta v where v.numero=(x.after_value->>'pedido_venta_numero')::bigint and v.cliente_id=cc.id))
   and (x.after_value->>'medio_pago' in('Cuenta corriente','Saldo a favor') or x.after_value->>'tipo'='cobro_cc');
  select expected_value-coalesce(sum((n.after_value->>'total')::numeric),0) into expected_value from business_internal.changed_records('notas_credito') n where n.before_value is null and n.after_value->>'cliente_id'=cc.id and n.after_value->'metadata'->>'medioReintegro'='Cuenta corriente';
  if amount is distinct from expected_value then raise exception 'El saldo de cuenta debe tener un cobro, aplicación o devolución de origen.' using errcode='42501';end if;
 end loop;
 -- Check the reverse direction too: no charge-to-account without its debit.
 for r in select * from business_internal.changed_records('movimientos_caja') where before_value is null and after_value->>'medio_pago' in('Cuenta corriente','Saldo a favor') loop
  if not exists(select 1 from business_internal.changed_records('cuenta_corriente_movimientos') x where x.before_value is null and x.after_value->>'tipo'='venta') then raise exception 'El pago de cuenta exige registrar la deuda o consumo del crédito.' using errcode='42501';end if;
 end loop;
 -- Financial metadata is not an escape hatch to manufacture a salary expense.
 for r in select * from business_internal.changed_records('movimientos_manuales') where before_value is null loop
  p=r.after_value;
  if p->>'tipo' not in('ingreso','egreso') or (p->>'monto')::numeric<=0 or length(trim(coalesce(p->>'descripcion','')))<3 then raise exception 'El asiento exige tipo, importe positivo y motivo.' using errcode='22023';end if;
  if p->>'categoria'='Sueldos' and operation not in('payroll.pay','payroll.advance','cash.reverse') then raise exception 'Los sueldos y adelantos se registran desde su operación específica.' using errcode='42501';end if;
 end loop;
 for r in select * from business_internal.changed_records('liquidaciones_sueldo') where before_value is null loop
  p=r.after_value;
  select coalesce(sum((x.after_value->>'monto')::numeric),0) into amount from business_internal.changed_records('movimientos_manuales') x where x.before_value is null and x.after_value->'metadata'->>'sueldoId'=r.record_id and x.after_value->>'tipo'='egreso';
  if amount is distinct from (p->>'neto')::numeric then raise exception 'El sueldo y su egreso deben coincidir.' using errcode='42501';end if;
 end loop;
end $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
