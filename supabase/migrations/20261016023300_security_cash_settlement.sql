create or replace function business_internal.cash_session_snapshot(session_row jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare rows jsonb='[]';totals jsonb;methods jsonb;event jsonb;r jsonb;medium text;status text;direction text;base numeric;interest numeric;source_row jsonb;source_id text;source_kind text;summary record;session_id text=coalesce(session_row->'metadata'->>'sesionId',session_row->>'id');has_opening boolean=false;
begin
 for r in select value from business_internal.before_children('caja_movimientos','caja_id',session_row->>'id') value order by (value->>'orden')::integer loop
  medium=coalesce(nullif(r->>'medio_pago',''),'Efectivo');base=(r->>'monto')::numeric;interest=coalesce((r->'metadata'->>'recargo')::numeric,0);
  direction=case r->>'tipo' when 'apertura' then 'apertura' when 'egreso' then 'egreso' else 'ingreso' end;
  source_row=null;source_id=null;source_kind='legacy';
  if r->'metadata'?'movimientoId' then source_id=r->'metadata'->>'movimientoId';source_kind='cobro';select to_jsonb(m) into source_row from public.movimientos_caja m where id=source_id;
  elsif r->'metadata'?'manualId' then source_id=r->'metadata'->>'manualId';source_kind='manual';select to_jsonb(m) into source_row from public.movimientos_manuales m where id=source_id;
  elsif r->'metadata'?'notaCreditoId' then source_id=r->'metadata'->>'notaCreditoId';source_kind='devolucion';select to_jsonb(m) into source_row from public.notas_credito m where id=source_id;
  end if;
  if source_row is not null then base=coalesce(case when source_kind='manual' then (source_row->'metadata'->'pagosReintegro'->coalesce((r->'metadata'->>'parte')::integer,0)->>'monto')::numeric end,(source_row->>'monto')::numeric,(source_row->>'total')::numeric,base);interest=coalesce((source_row->>'recargo')::numeric,0);end if;
  status=case when medium in('Cuenta corriente','Saldo a favor','Nota de crédito') then 'No dinerario' when coalesce(source_row->>'acreditacion',r->'metadata'->>'acreditacion')='pendiente' then 'A acreditar' when coalesce(source_row->>'acreditacion',r->'metadata'->>'acreditacion')='rechazada' then 'Rechazado' else 'Confirmado' end;
  if direction='apertura' then has_opening=true;status='Fondo';end if;
  event=jsonb_build_object('id',r->>'id','source',source_kind,'sourceId',coalesce(source_id,r->>'id'),'parte',coalesce((r->'metadata'->>'parte')::integer,0),'caja',session_row->>'canal','sucursal',session_row->>'sucursal','sesionId',session_id,'turno',session_row->>'turno','fecha',coalesce(r->'metadata'->>'fecha',session_row->>'fecha_apertura'),'hora',r->>'hora','usuario',r->>'usuario','descripcion',r->>'descripcion','medio',medium,'base',base,'interes',interest,'monto',base+interest,'direccion',direction,'estado',status,'ref',coalesce(source_row->>'referencia',''),'cliente','','categoria','');
  -- A verification in the same turn must not count a transfer twice.
  if source_id is not null and source_kind='cobro' and exists(select 1 from jsonb_array_elements(rows) e where e->>'sourceId'=source_id and e->>'source'='cobro') then continue;end if;
  rows=rows||jsonb_build_array(event);
 end loop;
 if not has_opening then rows=jsonb_build_array(jsonb_build_object('id',session_id||':apertura','source','apertura','sourceId',session_id,'caja',session_row->>'canal','sucursal',session_row->>'sucursal','sesionId',session_id,'turno',session_row->>'turno','fecha',session_row->>'fecha_apertura','hora',session_row->>'hora_apertura','usuario',session_row->>'usuario','descripcion','Fondo inicial','medio','Efectivo','base',coalesce((session_row->>'monto_inicial')::numeric,0),'interes',0,'monto',coalesce((session_row->>'monto_inicial')::numeric,0),'direccion','apertura','estado','Fondo'))||rows;end if;
 with events as(select * from jsonb_to_recordset(rows) as x(medio text,base numeric,interes numeric,monto numeric,direccion text,estado text)),
 grouped as(select medio,medio in('Cuenta corriente','Saldo a favor','Nota de crédito') no_dinerario,count(*) operaciones,
  coalesce(sum(base) filter(where direccion='apertura'),0) apertura,
  coalesce(sum(base) filter(where direccion='ingreso' and estado='Confirmado'),0) ingresos,
  coalesce(sum(interes) filter(where direccion='ingreso' and estado='Confirmado'),0) interes,
  coalesce(sum(monto) filter(where direccion='egreso' and estado='Confirmado'),0) egresos,
  coalesce(sum(monto) filter(where estado='A acreditar'),0) pendiente,
  coalesce(sum(monto) filter(where estado='Rechazado'),0) rechazado,
  coalesce(sum(case when direccion='egreso' then -base else base end) filter(where estado='No dinerario'),0) aplicaciones from events group by medio),
 values_json as(select jsonb_build_object('medio',medio,'noDinerario',no_dinerario,'operaciones',operaciones,'apertura',apertura,'ingresos',ingresos,'interes',interes,'egresos',egresos,'pendiente',pendiente,'rechazado',rechazado,'aplicaciones',aplicaciones,'totalIngresos',ingresos+interes,'neto',ingresos+interes-egresos) value from grouped)
 select coalesce(jsonb_agg(value),'[]') into methods from values_json;
 select jsonb_build_object('medios',methods,'ingresos',sum((v->>'ingresos')::numeric),'interes',sum((v->>'interes')::numeric),'cobrado',sum((v->>'totalIngresos')::numeric),'egresos',sum((v->>'egresos')::numeric),'neto',sum((v->>'neto')::numeric),'pendiente',sum((v->>'pendiente')::numeric),'rechazado',sum((v->>'rechazado')::numeric),'aplicaciones',sum((v->>'aplicaciones')::numeric),'efectivo',(select jsonb_build_object('fondo',(e->>'apertura')::numeric,'ingresos',(e->>'ingresos')::numeric,'egresos',(e->>'egresos')::numeric,'esperado',round((e->>'apertura')::numeric+(e->>'neto')::numeric,2)) from jsonb_array_elements(methods) e where e->>'medio'='Efectivo')) into totals from jsonb_array_elements(methods) v;
 return jsonb_build_object('version',1,'scope','turno','sucursal',session_row->>'sucursal','caja',session_row->>'canal','fecha',session_row->>'fecha_apertura','turno',session_row->>'turno','usuario',session_row->>'usuario','rows',rows,'totals',totals,'warnings','[]'::jsonb,'calculadoPorServidor',true);
end $$;

create or replace function business_internal.guard_cash_record(model_table text,old_row jsonb,new_row jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare op text=business_internal.current_operation();session_value jsonb;detail jsonb;actor text;expected_value numeric;counted numeric;recount numeric;ctx jsonb=coalesce(nullif(current_setting('peuser.operation_context',true),'')::jsonb,'{}');
begin
 select nombre into actor from public.perfiles where id=auth.uid();
 if model_table='cajas' then
  if op='cash.open' then
   if coalesce((old_row->>'abierta')::boolean,false) or not coalesce((new_row->>'abierta')::boolean,false) then raise exception 'La caja ya está abierta o la apertura es inválida.' using errcode='22023';end if;
   new_row=new_row||jsonb_build_object('usuario',actor,'fecha_apertura',(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date,'hora_apertura',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','HH24:MI'));
   new_row=jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')||jsonb_build_object('sesionId',gen_random_uuid(),'abiertaPorId',auth.uid(),'abiertaEn',clock_timestamp()));
  elsif op='cash.close' then
   if not coalesce((old_row->>'abierta')::boolean,false) or coalesce((new_row->>'abierta')::boolean,false) then raise exception 'La caja no tiene un turno abierto para rendir.' using errcode='22023';end if;
   new_row=old_row||jsonb_build_object('abierta',false,'metadata',coalesce(old_row->'metadata','{}')||jsonb_build_object('fondoSugerido',new_row->'metadata'->'fondoSugerido'));
  elsif business_internal.record_value(old_row) is distinct from business_internal.record_value(new_row) then raise exception 'La sesión se abre o se rinde mediante su operación específica.' using errcode='42501';end if;
 end if;
 if model_table='cierres_caja' then
  if old_row is null then
   if op<>'cash.close' or new_row->>'estado' is distinct from 'pendiente_control' then raise exception 'Primero se rinde el turno; luego se aprueba.' using errcode='42501';end if;
   select business_internal.operation_before('cajas',c.id) into session_value from public.cajas c where c.canal=new_row->>'canal' and c.sucursal=new_row->>'sucursal';
   if not coalesce((session_value->>'abierta')::boolean,false) then raise exception 'El turno ya no está abierto.' using errcode='22023';end if;
   if exists(select 1 from public.cierres_caja c where c.metadata->>'sesionId'=session_value->'metadata'->>'sesionId' and c.id<>new_row->>'id') then raise exception 'El turno ya fue rendido.' using errcode='23505';end if;
   detail=business_internal.cash_session_snapshot(session_value);
   expected_value=(detail->'totals'->'efectivo'->>'esperado')::numeric;counted=(new_row->>'contado')::numeric;
   if not business_internal.finite_amount(counted) or not business_internal.finite_amount((new_row->>'fondo_siguiente')::numeric) or (new_row->>'fondo_siguiente')::numeric>counted then raise exception 'Contado o fondo inválido.' using errcode='22023';end if;
   new_row=new_row||jsonb_build_object('otros_medios',(select coalesce(jsonb_object_agg(v->>'medio',coalesce((v->>'neto')::numeric,0)),'{}') from jsonb_array_elements(detail->'totals'->'medios') v where v->>'medio'<>'Efectivo'));
   new_row=jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')-'movimientos');
   new_row=new_row||jsonb_build_object('usuario',actor,'fecha',session_value->'fecha_apertura','turno',session_value->'turno','monto_inicial',session_value->'monto_inicial','esperado',expected_value,'diferencia',round(counted-expected_value,2),'controlado_por',null,'fecha_control',null,'recontado',null);
   new_row=jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')||jsonb_build_object('detalleCierre',detail,'sesionId',session_value->'metadata'->'sesionId','rendidoPorId',auth.uid(),'rendidoEn',clock_timestamp(),'fechaCierre',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','DD/MM/YYYY'),'horaCierre',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','HH24:MI')));
  else
   if op<>'cash.approve' or old_row->>'estado'<>'pendiente_control' or new_row->>'estado'<>'controlado' or not public.business_can('cierreFinalCaja') then raise exception 'La aprobación final requiere un cierre pendiente y cierreFinalCaja.' using errcode='42501';end if;
   if (business_internal.record_value(new_row)-array['estado','controlado_por','fecha_control','recontado','metadata']) is distinct from (business_internal.record_value(old_row)-array['estado','controlado_por','fecha_control','recontado','metadata']) then raise exception 'Aprobar no permite cambiar la rendición original.' using errcode='42501';end if;
   if (coalesce(new_row->'metadata','{}')-array['obsControl','diferenciaControl','controladoPorId','controladoEn']) is distinct from (coalesce(old_row->'metadata','{}')-array['obsControl','diferenciaControl','controladoPorId','controladoEn']) then raise exception 'El corte original del cierre se conserva.' using errcode='42501';end if;
   recount=(new_row->>'recontado')::numeric;
   if not business_internal.finite_amount(recount) then raise exception 'Recuento inválido.' using errcode='22023';end if;
   new_row=new_row||jsonb_build_object('controlado_por',actor,'fecha_control',(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date);
   new_row=jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')||jsonb_build_object('controladoPorId',auth.uid(),'controladoEn',clock_timestamp(),'diferenciaControl',round(recount-(old_row->>'esperado')::numeric,2)));
  end if;
 end if;
 return new_row;
end $$;

create or replace function business_internal.validate_cash_operation(operation text,operation_context jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare r record;v jsonb;source_value jsonb;session_value jsonb;id_value text;channel text;source_kind text;expected_value numeric;existing_count integer;
begin
 for r in select * from business_internal.changed_records('cajas') loop
  channel=r.after_value->>'canal';
  if not public.business_can(case when channel='pos' then 'cajaPos' else 'cajaPedidos' end) then raise exception 'Sin permiso para esta caja.' using errcode='42501';end if;
  if operation='cash.close' and not exists(select 1 from business_internal.changed_records('cierres_caja') c where c.before_value is null and c.after_value->>'canal'=channel and c.after_value->>'sucursal'=r.after_value->>'sucursal') then raise exception 'Cerrar una sesión exige rendirla en la misma transacción.' using errcode='22023';end if;
 end loop;
 for r in select * from business_internal.changed_records('caja_movimientos') loop
  if r.after_value is null then
   if operation<>'cash.close' or not exists(select 1 from business_internal.changed_records('cajas') c where c.record_id=r.before_value->>'caja_id' and (c.before_value->>'abierta')::boolean and not(c.after_value->>'abierta')::boolean) then raise exception 'No se puede retirar un movimiento del turno.' using errcode='42501';end if;
   continue;
  end if;
  if r.before_value is not null then continue;end if;
  v=r.after_value;
  select to_jsonb(c) into session_value from public.cajas c where id=v->>'caja_id';
  if not coalesce((session_value->>'abierta')::boolean,false) then raise exception 'La caja debe estar abierta.' using errcode='22023';end if;
  if not public.business_can(case session_value->>'canal' when 'pos' then 'cajaPos' else 'cajaPedidos' end) then raise exception 'Sin permiso para esta caja.' using errcode='42501';end if;
  source_value=null;source_kind=null;
  if v->>'tipo'='apertura' and operation='cash.open' then
   if (select count(*) from public.caja_movimientos m where m.caja_id=v->>'caja_id' and m.tipo='apertura')<>1 or v->>'medio_pago'<>'Efectivo' then raise exception 'La apertura genera un solo fondo en efectivo.' using errcode='42501';end if;
   expected_value=(session_value->>'monto_inicial')::numeric;
  elsif v->'metadata'?'movimientoId' then
   id_value=v->'metadata'->>'movimientoId';source_kind='cobro';select to_jsonb(m) into source_value from public.movimientos_caja m where id=id_value;expected_value=(source_value->>'monto')::numeric;
   if source_value->>'sucursal' is distinct from session_value->>'sucursal' or coalesce(source_value->>'canal','pos') is distinct from session_value->>'canal' or v->>'medio_pago' is distinct from source_value->>'medio_pago' then raise exception 'El cobro corresponde a otra caja o medio.' using errcode='42501';end if;
  elsif v->'metadata'?'manualId' then
   id_value=v->'metadata'->>'manualId';source_kind='manual';select to_jsonb(m) into source_value from public.movimientos_manuales m where id=id_value;
   expected_value=coalesce((source_value->'metadata'->'pagosReintegro'->coalesce((v->'metadata'->>'parte')::integer,0)->>'monto')::numeric,(source_value->>'monto')::numeric);
   if v->>'medio_pago' is distinct from coalesce(source_value->'metadata'->'pagosReintegro'->coalesce((v->'metadata'->>'parte')::integer,0)->>'medio',source_value->'metadata'->>'medioPago','Efectivo') then raise exception 'El medio de caja debe coincidir con su asiento de origen.' using errcode='42501';end if;
   if source_value->>'sucursal' is distinct from session_value->>'sucursal' or coalesce(source_value->>'caja','pos') is distinct from session_value->>'canal' or v->>'tipo' is distinct from source_value->>'tipo' then raise exception 'El asiento corresponde a otra caja o tipo.' using errcode='42501';end if;
  elsif v->'metadata'?'notaCreditoId' then
   id_value=v->'metadata'->>'notaCreditoId';source_kind='devolucion';select to_jsonb(n) into source_value from public.notas_credito n where id=id_value;expected_value=(source_value->>'total')::numeric;
   if v->>'tipo'<>'egreso' or source_value->>'sucursal' is distinct from session_value->>'sucursal' then raise exception 'Reintegro de otra caja.' using errcode='42501';end if;
  else raise exception 'El movimiento del turno necesita un asiento o documento de origen.' using errcode='42501';end if;

  if source_kind='cobro' then
   if v->>'tipo' not in('venta','ingreso') or coalesce((v->'metadata'->>'recargo')::numeric,0) is distinct from coalesce((source_value->>'recargo')::numeric,0) then raise exception 'El turno debe reflejar el sentido y recargo del cobro original.' using errcode='42501';end if;
   if operation='transfer.verify' then
    if not exists(select 1 from business_internal.changed_records('movimientos_caja') x where x.record_id=id_value and x.before_value is not null and x.after_value->>'acreditacion'='acreditada') then raise exception 'El evento exige acreditar un cobro en la misma operación.' using errcode='42501';end if;
   elsif business_internal.operation_before('movimientos_caja',id_value) is not null then raise exception 'No se puede volver a ingresar un cobro histórico a otro turno.' using errcode='42501';end if;
  elsif source_kind='manual' and business_internal.operation_before('movimientos_manuales',id_value) is not null then raise exception 'El turno no puede repetir un asiento histórico.' using errcode='42501';
  elsif source_kind='devolucion' and business_internal.operation_before('notas_credito',id_value) is not null then raise exception 'La devolución ya fue contabilizada.' using errcode='42501';end if;

  if expected_value is null or (v->>'monto')::numeric is distinct from expected_value then raise exception 'El importe no coincide con su origen.' using errcode='42501';end if;
  if source_kind is not null and exists(select 1 from public.caja_movimientos m where m.id<>v->>'id' and m.caja_id=v->>'caja_id' and
    coalesce(m.metadata->>'movimientoId',m.metadata->>'manualId',m.metadata->>'notaCreditoId')=id_value and coalesce(m.metadata->>'parte','0')=coalesce(v->'metadata'->>'parte','0') and coalesce(m.metadata->>'acreditacionEvento','false')=coalesce(v->'metadata'->>'acreditacionEvento','false')) then raise exception 'El asiento ya está vinculado al turno.' using errcode='23505';end if;
  if operation<>'transfer.verify' and coalesce((v->'metadata'->>'acreditacionEvento')::boolean,false) then raise exception 'Acreditar exige su permiso específico.' using errcode='42501';end if;
 end loop;

 -- A ledger entry cannot be omitted from an open cash turn by omitting the browser cache.
 for r in select * from business_internal.changed_records('movimientos_caja') where before_value is null loop
  v=r.after_value;
  select to_jsonb(c) into session_value from public.cajas c where canal=coalesce(v->>'canal','pos') and sucursal=v->>'sucursal' and abierta;
  if session_value is null or not exists(select 1 from business_internal.changed_records('caja_movimientos') x where x.before_value is null and x.after_value->>'caja_id'=session_value->>'id' and x.after_value->'metadata'->>'movimientoId'=r.record_id) then raise exception 'El cobro debe ingresar al turno abierto de su caja.' using errcode='42501';end if;
 end loop;
 for r in select * from business_internal.changed_records('movimientos_manuales') where before_value is null and after_value->>'caja' in('pos','pedidos') loop
  v=r.after_value;
  select to_jsonb(c) into session_value from public.cajas c where canal=v->>'caja' and sucursal=v->>'sucursal' and abierta;
  if session_value is null or not exists(select 1 from business_internal.changed_records('caja_movimientos') x where x.before_value is null and x.after_value->>'caja_id'=session_value->>'id' and x.after_value->'metadata'->>'manualId'=r.record_id) then raise exception 'El asiento de caja y su turno se registran juntos.' using errcode='42501';end if;
 end loop;

 if operation='cash.reverse' then
  id_value=operation_context->>'sourceId';
  select to_jsonb(m) into source_value from public.movimientos_manuales m where id=id_value for update;
  if coalesce(source_value->>'categoria','')<>'' or coalesce(source_value->'metadata','{}') ?| array['reversoDe','sueldoId','empleadoId','proveedorId','pagoProveedorId'] or source_value->>'descripcion' like 'Reintegro por cancelación%' then raise exception 'Este documento se corrige desde su operación específica.' using errcode='42501';end if;
  if source_value is null or length(trim(coalesce(operation_context->>'reason','')))<3 or not public.business_branch_allowed(source_value->>'sucursal') then raise exception 'Elegí un asiento propio y un motivo para revertirlo.' using errcode='22023';end if;
  if exists(select 1 from public.movimientos_manuales where metadata->>'reversoDe'=id_value and business_internal.operation_before('movimientos_manuales',id) is not null) then raise exception 'Este asiento ya tiene reverso.' using errcode='23505';end if;
  select count(*) into existing_count from business_internal.changed_records('movimientos_manuales') where before_value is null;
  if existing_count<>1 then raise exception 'El reverso genera un único asiento compensatorio.';end if;
  for r in select * from business_internal.changed_records('movimientos_manuales') where before_value is null loop
   if (r.after_value->>'monto')::numeric<>(source_value->>'monto')::numeric or r.after_value->>'sucursal' is distinct from source_value->>'sucursal' or r.after_value->>'caja' is distinct from source_value->>'caja' or
      r.after_value->>'tipo' is distinct from (case source_value->>'tipo' when 'ingreso' then 'egreso' else 'ingreso' end) or r.after_value->'metadata'->>'reversoDe' is distinct from id_value then raise exception 'El reverso debe compensar exactamente el asiento original.' using errcode='42501';end if;
  end loop;
 end if;
end $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
