-- Cerrar turno fallaba con «column reference "base" is ambiguous»: la función declara la variable base
-- y la consulta de totales por medio usaba una columna con el mismo nombre. Se califican las columnas con el alias e.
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
 grouped as(select e.medio,e.medio in('Cuenta corriente','Saldo a favor','Nota de crédito') no_dinerario,count(*) operaciones,
  coalesce(sum(e.base) filter(where e.direccion='apertura'),0) apertura,
  coalesce(sum(e.base) filter(where e.direccion='ingreso' and e.estado='Confirmado'),0) ingresos,
  coalesce(sum(e.interes) filter(where e.direccion='ingreso' and e.estado='Confirmado'),0) interes,
  coalesce(sum(e.monto) filter(where e.direccion='egreso' and e.estado='Confirmado'),0) egresos,
  coalesce(sum(e.monto) filter(where e.estado='A acreditar'),0) pendiente,
  coalesce(sum(e.monto) filter(where e.estado='Rechazado'),0) rechazado,
  coalesce(sum(case when e.direccion='egreso' then -e.base else e.base end) filter(where e.estado='No dinerario'),0) aplicaciones from events e group by e.medio),
 values_json as(select jsonb_build_object('medio',g.medio,'noDinerario',g.no_dinerario,'operaciones',g.operaciones,'apertura',g.apertura,'ingresos',g.ingresos,'interes',g.interes,'egresos',g.egresos,'pendiente',g.pendiente,'rechazado',g.rechazado,'aplicaciones',g.aplicaciones,'totalIngresos',g.ingresos+g.interes,'neto',g.ingresos+g.interes-g.egresos) value from grouped g)
 select coalesce(jsonb_agg(v.value),'[]') into methods from values_json v;
 select jsonb_build_object('medios',methods,'ingresos',sum((v->>'ingresos')::numeric),'interes',sum((v->>'interes')::numeric),'cobrado',sum((v->>'totalIngresos')::numeric),'egresos',sum((v->>'egresos')::numeric),'neto',sum((v->>'neto')::numeric),'pendiente',sum((v->>'pendiente')::numeric),'rechazado',sum((v->>'rechazado')::numeric),'aplicaciones',sum((v->>'aplicaciones')::numeric),'efectivo',(select jsonb_build_object('fondo',(e->>'apertura')::numeric,'ingresos',(e->>'ingresos')::numeric,'egresos',(e->>'egresos')::numeric,'esperado',round((e->>'apertura')::numeric+(e->>'neto')::numeric,2)) from jsonb_array_elements(methods) e where e->>'medio'='Efectivo')) into totals from jsonb_array_elements(methods) v;
 return jsonb_build_object('version',1,'scope','turno','sucursal',session_row->>'sucursal','caja',session_row->>'canal','fecha',session_row->>'fecha_apertura','turno',session_row->>'turno','usuario',session_row->>'usuario','rows',rows,'totals',totals,'warnings','[]'::jsonb,'calculadoPorServidor',true);
end $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
