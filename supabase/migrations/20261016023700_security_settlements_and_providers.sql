
create or replace function business_internal.validate_transport_settlement(operation text) returns void
language plpgsql security definer set search_path='' as $$
declare r record;i jsonb;t jsonb;o jsonb;after_t jsonb;expense jsonb;old_expense jsonb;new_expense jsonb;model text;kind text;source_id text;amount numeric;gross numeric;advances numeric;expected_value numeric;seen text[];identity_key text;
begin
 for r in select * from business_internal.changed_records('pagos_chofer') where before_value is null loop
  if operation<>'transport.settle' or not public.business_can('transportePagar') then raise exception 'Liquidar viajes requiere transportePagar.' using errcode='42501';end if;
  gross=0;advances=0;seen=array[]::text[];
  if coalesce(jsonb_array_length(r.after_value->'detalle'->'items'),0)=0 then raise exception 'La liquidación necesita conceptos de origen.' using errcode='22023';end if;
  for i in select value from jsonb_array_elements(r.after_value->'detalle'->'items') loop
   identity_key=coalesce(i->>'tipo','')||':'||coalesce(i->>'viajeKey','')||':'||coalesce(i->>'id','');
   if identity_key=any(seen) then raise exception 'Un concepto no puede liquidarse dos veces.' using errcode='23505';end if;seen=array_append(seen,identity_key);
   kind=i->>'tipo';source_id=i->>'id';expected_value=null;
   if kind='adelanto' then
    o=business_internal.operation_before('adelantos_chofer',source_id);after_t=business_internal.operation_after('adelantos_chofer',source_id);
    if o is null or coalesce(o->>'descontado','')<>'' or o->>'empleado_id' is distinct from r.after_value->>'empleado_id' or after_t->>'descontado' is distinct from r.record_id then raise exception 'Adelanto inexistente, de otro chofer o ya descontado.' using errcode='42501';end if;
    expected_value=-(o->>'monto')::numeric;advances=advances-expected_value;
   else
    if kind='reint' then
     kind=split_part(i->>'viajeKey',':',1);source_id=substr(i->>'viajeKey',length(kind)+2);
    end if;
    model=case kind when 'viaje' then 'viajes_proveedor' when 'flete' then 'fletes' when 'interno' then 'trabajos_transporte' else null end;
    if model is null then raise exception 'Tipo de concepto inválido.' using errcode='22023';end if;
    o=business_internal.operation_before(model,source_id);after_t=business_internal.operation_after(model,source_id);
    if o is null or o->>'chofer_id' is distinct from r.after_value->>'empleado_id' then raise exception 'El viaje no corresponde al chofer.' using errcode='42501';end if;
    if i->>'tipo'='reint' then
     select e into expense from jsonb_array_elements(coalesce(o->'egresos','[]')) e where e->>'id'=i->>'id';
     select e into new_expense from jsonb_array_elements(coalesce(after_t->'egresos','[]')) e where e->>'id'=i->>'id';
     if expense is null or expense->>'abona'<>'chofer' or coalesce(expense->>'reintegrado','')<>'' or new_expense->>'reintegrado' is distinct from r.record_id then raise exception 'Gasto inexistente o ya reintegrado.' using errcode='42501';end if;
     expected_value=round((expense->>'cantidad')::numeric*(expense->>'pu')::numeric,2);
    else
     if coalesce(o->>'pagado_chofer','')<>'' or after_t->>'pagado_chofer' is distinct from r.record_id then raise exception 'El viaje ya estaba liquidado o falta su vinculación.' using errcode='42501';end if;
     expected_value=business_internal.driver_trip_amount(kind,o);
    end if;
    gross=gross+expected_value;
   end if;
   if not business_internal.finite_amount(expected_value,true) or (i->>'monto')::numeric is distinct from expected_value then raise exception 'El importe no coincide con el concepto de origen.' using errcode='42501';end if;
  end loop;
  if (r.after_value->>'bruto')::numeric is distinct from gross or (r.after_value->>'adelantos')::numeric is distinct from advances or (r.after_value->>'neto')::numeric is distinct from round(gross-advances,2) or (r.after_value->'detalle'->>'total')::numeric is distinct from round(gross-advances,2) then raise exception 'El neto de la liquidación debe derivarse de sus conceptos.' using errcode='42501';end if;
 end loop;
end $$;

create or replace function business_internal.guard_transport_record(model_table text,old_row jsonb,new_row jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare op text=business_internal.current_operation();e jsonb;n jsonb;p jsonb;payment_id text;
begin
 if model_table in('fletes','trabajos_transporte','viajes_proveedor') then
  if op='transport.settle' then
   if (business_internal.record_value(new_row)-array['pagado_chofer','egresos']) is distinct from (business_internal.record_value(old_row)-array['pagado_chofer','egresos']) then raise exception 'Liquidar no permite editar el viaje.' using errcode='42501';end if;
  elsif old_row->>'pagado_chofer' is distinct from new_row->>'pagado_chofer' then raise exception 'La liquidación del chofer exige su operación específica.' using errcode='42501';end if;
  if coalesce(old_row->>'pagado_chofer','')<>'' and (business_internal.record_value(old_row)-array['factura','cobrado','egresos']) is distinct from (business_internal.record_value(new_row)-array['factura','cobrado','egresos']) then raise exception 'Las condiciones del viaje liquidado son históricas.' using errcode='42501';end if;
  for e in select value from jsonb_array_elements(coalesce(old_row->'egresos','[]')) loop
   select value into n from jsonb_array_elements(coalesce(new_row->'egresos','[]')) where value->>'id'=e->>'id';
   if coalesce(e->>'reintegrado','')<>'' and n is distinct from e then raise exception 'Un gasto reintegrado no se edita ni se elimina.' using errcode='42501';end if;
   if op='transport.settle' and (n-'reintegrado') is distinct from (e-'reintegrado') then raise exception 'Reintegrar conserva el gasto original.' using errcode='42501';end if;
   if op<>'transport.settle' and n->>'reintegrado' is distinct from e->>'reintegrado' then raise exception 'Reintegrar exige liquidación.' using errcode='42501';end if;

  end loop;
 elsif model_table='adelantos_chofer' and old_row is not null then
  if op<>'transport.settle' or (business_internal.record_value(new_row)-'descontado') is distinct from (business_internal.record_value(old_row)-'descontado') or coalesce(old_row->>'descontado','')<>'' then raise exception 'El adelanto del chofer se conserva y solo se descuenta al liquidar.' using errcode='42501';end if;
 end if;
 return new_row;
end $$;

create or replace function business_internal.validate_provider_operations(operation text) returns void
language plpgsql security definer set search_path='' as $$
declare r record;p jsonb;
begin
 for r in select * from business_internal.changed_records('movimientos_proveedor') where after_value is not null loop
  p=r.after_value;
  if p->>'tipo'='pago' and operation<>'provider.pay' then raise exception 'Registrar pagos a proveedores requiere proveedoresPagos.' using errcode='42501';end if;
  if p->>'tipo' not in('factura','pago','nota_credito') then raise exception 'Tipo de asiento de proveedor inválido.' using errcode='22023';end if;
  if p->>'tipo'='factura' and abs((p->>'neto')::numeric+(p->>'iva')::numeric-(p->>'total')::numeric)>0.01 then raise exception 'El total de factura no coincide con neto e IVA.' using errcode='22023';end if;
  if p->>'oc_id' is not null and not exists(select 1 from public.ordenes_compra oc where oc.id=p->>'oc_id' and oc.proveedor_id=p->>'proveedor_id' and oc.sucursal=p->>'sucursal') then raise exception 'La orden corresponde a otro proveedor o sucursal.' using errcode='42501';end if;
 end loop;
end $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
