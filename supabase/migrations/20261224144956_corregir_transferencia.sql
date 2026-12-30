-- 24/12/2026 · «No impactó» pregunta qué pasó con la transferencia. Que el cliente siga debiendo es el circuito de siempre
-- (transfer.verify). Acá están los otros dos casos, solo para Dueño y Administrador general y siempre con motivo:
--  · 'cambio': el cliente pagó de otra forma. Cambia el medio del cobro y no queda deuda.
--  · 'anulada': se cargó por error o dos veces. El cobro queda en $ 0 y «Anulado» (no se borra), sale de la caja y no genera
--    deuda: si era de una venta, vuelve a faltar ese pago; si era de cuenta corriente, el cliente vuelve a deber lo que descontó.
-- Si el turno ya se cerró, el cierre conserva sus números y recibe un evento «correccion_venta», igual que al corregir una venta.
create or replace function pg_temp.patch_function(signature text,replacements text[]) returns void language plpgsql as $$
declare d text=replace(pg_get_functiondef(signature::regprocedure),E'\r','');i int;a text;b text;
begin
 for i in 1..array_length(replacements,1) by 2 loop
  a=replace(replacements[i],E'\r','');b=replace(replacements[i+1],E'\r','');
  if position(a in d)=0 then raise exception 'Patrón no encontrado en %: %',signature,a;end if;
  if (length(d)-length(replace(d,a,'')))<>length(a) then raise exception 'Patrón ambiguo (aparece más de una vez) en %: %',signature,a;end if;
  d=replace(d,a,b);
 end loop;
 execute d;
end $$;

select pg_temp.patch_function('business_internal.operation_guard()',array[
 $a$ if not business_internal.operation_table_allowed(operation,tg_table_name) then$a$,
 $b$ if current_setting('peuser.transfer_correct',true)='on' and operation='transfer.correct' and (tg_op='UPDATE'
  and tg_table_name in('ventas','venta_pagos','pedidos_venta','pedido_venta_pagos','acopio_pagos','movimientos_caja','caja_movimientos','cierres_caja','entregas')
  or tg_op='INSERT' and tg_table_name='cuenta_corriente_movimientos') then return new;end if;
 if not business_internal.operation_table_allowed(operation,tg_table_name) then$b$]);
-- Única excepción de Consumidor final: si se anula su cobro, la venta espera el pago completo (cobrarla en partes sigue prohibido).
select pg_temp.patch_function('business_internal.protect_final_consumer()',array[
 $a$ if new.cliente_id='consumidor-final' and ($a$,
 $b$ if new.cliente_id='consumidor-final' and coalesce(current_setting('peuser.transfer_correct',true),'')<>'on' and ($b$]);
-- Un cobro anulado antes de cerrar figura «Anulado» (en $ 0) en el corte del turno.
do $p$
declare f regprocedure;
begin
 select p.oid::regprocedure into strict f from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='cash_session_snapshot';
 perform pg_temp.patch_function(f::text,array[
  $a$='rechazada' then 'Rechazado' else$a$,$b$='rechazada' then 'Rechazado' when source_row->>'acreditacion'='anulada' then 'Anulado' else$b$]);
end $p$;

create or replace function public.correct_transfer(payload jsonb,request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 rol text;actor text;result text;reason text;fingerprint text;receipt business_internal.mutation_receipts;rev bigint;response_value jsonb;
 stamp timestamptz=clock_timestamp();hoy date=(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date;
 dia text=to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','DD/MM/YYYY');hora_txt text=to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','HH24:MI');
 fix_id text='ct_'||replace(gen_random_uuid()::text,'-','');voided boolean;
 mov public.movimientos_caja;s public.ventas;pv public.pedidos_venta;client text;label text;medium text;amount numeric;extra numeric;acred text;ref text;people jsonb='{}';
 md jsonb;patch jsonb;mark jsonb;touched integer;n integer;due numeric;paid numeric;media text[];before_pay jsonb;after_pay jsonb;chg jsonb;cash_delta numeric;pos integer;ent_id text;c record;
begin
 perform public.get_business_identity();
 select p.rol_id,p.nombre into rol,actor from public.perfiles p where p.id=auth.uid() and p.activo;
 if rol is null or rol not in('dueno','admin_general') then raise exception 'Solo el Dueño o el Administrador general pueden anular una transferencia o cambiarle el medio de pago.' using errcode='42501';end if;
 if request_id is null or jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>20000 then raise exception 'Solicitud inválida.' using errcode='22023';end if;
 fingerprint=encode(sha256(convert_to('transfer.correct'||payload::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(17052028);
 select * into receipt from business_internal.mutation_receipts r where r.request_id=correct_transfer.request_id;
 if found then
  if receipt.user_id is distinct from auth.uid() or receipt.operation is distinct from 'transfer.correct' or receipt.request_hash is distinct from fingerprint then raise exception 'El identificador pertenece a otra solicitud.' using errcode='42501';end if;
  return receipt.response;
 end if;
 select revision into rev from public.business_revision where id for update;

 result=payload->>'resultado';
 if result is null or result not in('cambio','anulada') then raise exception 'Elegí qué pasó con la transferencia.' using errcode='22023';end if;
 voided=result='anulada';
 reason=btrim(coalesce(payload->>'motivo',''));
 if length(reason)<10 then raise exception 'Escribí el motivo (mínimo 10 caracteres).' using errcode='22023';end if;
 if length(reason)>500 then raise exception 'El motivo es demasiado largo.' using errcode='22023';end if;
 select * into mov from public.movimientos_caja where id=payload->>'movimientoId' for update;
 if mov.id is null or mov.medio_pago not in('Transferencia','Billetera virtual / QR','E-cheq') then raise exception 'La transferencia no existe.' using errcode='22023';end if;
 if not public.business_branch_allowed(mov.sucursal) then raise exception 'No tenés acceso a esta sucursal.' using errcode='42501';end if;
 if mov.acreditacion='acreditada' then raise exception 'Esa transferencia está acreditada: primero el Dueño tiene que revertir la acreditación.' using errcode='22023';end if;
 if mov.acreditacion is distinct from 'pendiente' or (payload->>'monto')::numeric is distinct from mov.monto or payload->>'medioActual' is distinct from mov.medio_pago then
  raise exception 'La transferencia cambió mientras la revisabas. Volvé a abrirla.' using errcode='PT409';end if;

 if mov.tipo='venta' then
  select * into s from public.ventas where numero=mov.pedido_numero for update;
  if s.numero is null or s.estado not in('pagado','pendiente_pago') then raise exception 'La venta de esa transferencia no admite cambios.' using errcode='22023';end if;
  if voided and exists(select 1 from public.notas_credito x where x.pedido_numero=s.numero) then raise exception 'Esa venta tiene una devolución: no se puede anular su cobro.' using errcode='22023';end if;
  client=s.cliente_id;label='#'||s.numero;
 elsif mov.tipo='cobro_pedido' then
  select * into pv from public.pedidos_venta where numero=mov.pedido_venta_numero for update;
  if pv.numero is null or pv.etapa not in('solicitado','recibido','entregado') then raise exception 'El pedido de esa transferencia no admite cambios.' using errcode='22023';end if;
  client=pv.cliente_id;label='PV-'||pv.numero;
 elsif mov.tipo='cobro_cc' then
  client=mov.metadata->>'clienteId';label='Cuenta corriente';
  if client is null then raise exception 'La transferencia no tiene un cliente identificable.' using errcode='22023';end if;
 else raise exception 'Ese cobro no se corrige desde acá.' using errcode='22023';end if;

 if voided then medium=mov.medio_pago;amount=0;extra=0;acred='anulada';ref=mov.referencia;
 else
  medium=payload->>'medio';amount=mov.monto;extra=coalesce(mov.recargo,0);
  if medium is null or medium not in('Efectivo','Transferencia','Billetera virtual / QR') then raise exception 'Elegí con qué pagó: efectivo, transferencia o billetera virtual / QR.' using errcode='22023';end if;
  acred=case when medium='Efectivo' then null else 'pendiente' end;
  if medium<>'Efectivo' then
   ref=left(btrim(coalesce(payload->>'referencia','')),100);
   people=jsonb_strip_nulls(jsonb_build_object('ordenante',nullif(left(btrim(coalesce(payload->>'ordenante','')),120),''),'aliasId',nullif(left(btrim(coalesce(payload->>'aliasId','')),80),''),'alias',nullif(left(btrim(coalesce(payload->>'alias','')),120),'')));
  end if;
  if medium=mov.medio_pago and ref=coalesce(mov.referencia,'') and (people->>'ordenante') is not distinct from (mov.metadata->>'ordenante') and (people->>'aliasId') is not distinct from (mov.metadata->>'aliasId') then
   raise exception 'No cambiaste nada: es la misma transferencia.' using errcode='22023';end if;
 end if;

 perform set_config('peuser.operation','transfer.correct',true);perform set_config('peuser.request_id',request_id::text,true);
 perform set_config('peuser.operation_context','{}',true);perform set_config('peuser.transfer_correct','on',true);

 -- 1) El cobro. Nunca se borra: guarda qué decía antes, quién lo cambió, cuándo y por qué.
 mark=jsonb_strip_nulls(jsonb_build_object('id',fix_id,'monto',mov.monto,'recargo',coalesce(mov.recargo,0),'motivo',reason,'usuario',actor,'usuarioId',auth.uid(),'fecha',dia,'hora',hora_txt));
 md=coalesce(mov.metadata,'{}');
 if voided then
  md=md||jsonb_build_object('anulada',mark);patch=jsonb_build_object('anulado',mark-'usuarioId'-'id');
  if md?'interesDemora' then md=md||'{"interesDemora":0}';end if;
 else
  md=(md-array['ordenante','ordenanteEsCliente','aliasId','alias'])||people||jsonb_build_object('correcciones',coalesce(md->'correcciones','[]')||jsonb_build_array(mark||jsonb_strip_nulls(jsonb_build_object('medio',mov.medio_pago,'referencia',mov.referencia,'ordenante',md->'ordenante','alias',md->'alias'))));
  patch=people;
 end if;
 update public.movimientos_caja set medio_pago=medium,monto=amount,recargo=extra,acreditacion=acred,referencia=ref,metadata=md where id=mov.id;

 -- 2) El recibo en la venta, el pedido o el acopio: el mismo cobro, buscado por su vínculo.
 if mov.tipo='venta' then
  select coalesce(jsonb_agg(jsonb_build_object('medio',p.medio,'monto',p.monto) order by p.orden),'[]') into before_pay from public.venta_pagos p where p.venta_numero=s.numero and not p.metadata?'anulado';
  update public.venta_pagos p set medio=medium,monto=amount,recargo=extra,referencia=ref,
   metadata=(case when voided then p.metadata else p.metadata-array['ordenante','ordenanteEsCliente','aliasId','alias'] end)||patch||case when voided and p.metadata?'interesDemora' then '{"interesDemora":0}'::jsonb else '{}'::jsonb end
   where p.venta_numero=s.numero and p.metadata->>'movimientoId'=mov.id;
  get diagnostics touched=row_count;
  update public.acopio_pagos p set medio=case when voided then p.medio else medium end,monto=amount,metadata=(p.metadata-'acreditacion')||jsonb_strip_nulls(jsonb_build_object('acreditacion',acred))||patch where p.metadata->>'movimientoId'=mov.id;
  get diagnostics n=row_count;touched=touched+n;
 elsif mov.tipo='cobro_pedido' then
  update public.pedido_venta_pagos p set medio=medium,monto=amount,referencia=ref,acreditacion=acred,
   metadata=(case when voided then p.metadata else p.metadata-array['ordenante','ordenanteEsCliente','aliasId','alias'] end)||patch||case when voided and p.metadata?'recargo' then '{"recargo":0}'::jsonb else '{}'::jsonb end
   where p.pedido_numero=pv.numero and p.metadata->>'movimientoId'=mov.id;
  get diagnostics touched=row_count;
 else touched=1;end if;
 if touched=0 then raise exception 'No se encontró el recibo de esa transferencia.' using errcode='22023';end if;

 -- 3) El turno, si sigue abierto.
 update public.caja_movimientos x set monto=amount,medio_pago=medium,descripcion=left(x.descripcion,300)||case when voided then ' · ANULADA' else ' · pasó a '||medium end,
  metadata=(x.metadata-array['ordenante','ordenanteEsCliente','aliasId','alias','acreditacion','referencia','recargo'])||case when voided then '{}' else people end||jsonb_strip_nulls(jsonb_build_object('acreditacion',acred,'referencia',ref,'recargo',nullif(extra,0)))
  where x.metadata->>'movimientoId'=mov.id;

 -- 4) Lo que queda por cobrar.
 if mov.tipo='venta' then
  select coalesce(sum(p.monto) filter(where p.medio<>'Nota de crédito'),0),array_agg(distinct p.medio) filter(where not p.metadata?'anulado'),coalesce(jsonb_agg(jsonb_build_object('medio',p.medio,'monto',p.monto) order by p.orden) filter(where not p.metadata?'anulado'),'[]')
   into paid,media,after_pay from public.venta_pagos p where p.venta_numero=s.numero;
  due=greatest(0,round(s.total-coalesce((s.metadata->'creditoNC'->>'monto')::numeric,0)-paid,2));
  md=coalesce(s.metadata,'{}')||jsonb_build_object('correcciones',coalesce(s.metadata->'correcciones','[]')||jsonb_build_array(jsonb_build_object('id',fix_id,'transferencia',result,'motivo',reason,'usuario',actor,'usuarioId',auth.uid(),'fecha',dia,'hora',hora_txt,'instante',stamp,
   'antes',jsonb_build_object('total',s.total,'pagos',before_pay),'agregados','[]'::jsonb,'despues',jsonb_build_object('total',s.total,'pagos',after_pay))));
  if voided and s.modalidad is distinct from 'acopio' and due>0 then
   md=md||jsonb_build_object('fechaDespacho',coalesce(md->>'fechaDespacho',to_char(coalesce(s.fecha_cobro,s.fecha),'DD/MM/YYYY')));
   update public.ventas set estado='pendiente_pago',fecha_cobro=case when media is null then null else fecha_cobro end,medio_pago=case when media is null then 'Sin cobro' when cardinality(media)=1 then media[1] else 'Mixto' end,metadata=md where numero=s.numero;
   select e.id into ent_id from public.entregas e where e.pedido_numero=s.numero order by e.orden limit 1;
   update public.entregas e set metadata=coalesce(e.metadata,'{}')||'{"cobrado":false}'::jsonb||case when e.id=ent_id and coalesce((s.entrega->>'contrarrembolso')::boolean,false) then jsonb_build_object('aCobrar',due) else '{}'::jsonb end,
    historial=coalesce(e.historial,'[]')||jsonb_build_array(jsonb_build_object('estado',e.estado,'fecha',dia,'usuario',actor,'detalle','Se anuló una transferencia cargada por error; faltan cobrar $ '||due)) where e.pedido_numero=s.numero and e.estado<>'cancelado';
  else update public.ventas set medio_pago=case when media is null then 'Sin cobro' when cardinality(media)=1 then media[1] else 'Mixto' end,metadata=md where numero=s.numero;end if;
 elsif mov.tipo='cobro_pedido' then
  select coalesce(sum(p.monto),0) into paid from public.pedido_venta_pagos p where p.pedido_numero=pv.numero;due=greatest(0,round(pv.total-paid,2));
  update public.pedidos_venta set historial=coalesce(historial,'[]')||jsonb_build_array(jsonb_build_object('etapa',etapa,'fecha',dia,'usuario',actor,'detalle',
   case when voided then 'Se anuló la transferencia de $ '||mov.monto else 'La transferencia de $ '||mov.monto||' pasó a '||medium end||': '||reason)) where numero=pv.numero;
  if voided and coalesce((pv.entrega->>'contrarrembolso')::boolean,false) and pv.metadata->>'entregaId' is not null then
   update public.entregas e set metadata=coalesce(e.metadata,'{}')||jsonb_build_object('aCobrar',due,'cobrado',due=0),
    historial=coalesce(e.historial,'[]')||jsonb_build_array(jsonb_build_object('estado',e.estado,'fecha',dia,'usuario',actor,'detalle','Se anuló una transferencia cargada por error; faltan cobrar $ '||due)) where e.id=pv.metadata->>'entregaId';
  end if;
 elsif voided then
  select count(*) into pos from public.cuenta_corriente_movimientos where cliente_id=client;
  insert into public.cuenta_corriente_movimientos(id,cliente_id,orden,fecha,tipo,monto,comprobante,observacion,usuario,metadata)
   values(format('[%s,%s]',to_jsonb(client)::text,pos),client,pos,hoy,'venta',mov.monto,coalesce(mov.referencia,''),'Se anuló una transferencia cargada por error: vuelve a la deuda del cliente',actor,jsonb_build_object('movimientoAnulado',mov.id));
 end if;

 -- 5) Turno ya cerrado: conserva sus números y recibe la corrección como evento.
 chg=jsonb_strip_nulls(jsonb_build_object('movimientoId',mov.id,'nuevo',false,'anulado',case when voided then true end,'antes',jsonb_build_object('medio',mov.medio_pago,'monto',mov.monto,'recargo',coalesce(mov.recargo,0)),'despues',jsonb_build_object('medio',medium,'monto',amount,'recargo',extra)));
 cash_delta=case when medium='Efectivo' then amount+extra else 0 end;
 for c in select x.id,x.metadata from public.cierres_caja x where x.sucursal=mov.sucursal and (x.metadata->'detalleCierre'->'rows' @> jsonb_build_array(jsonb_build_object('sourceId',mov.id))
   or x.metadata->'eventos' @> jsonb_build_array(jsonb_build_object('tipo','correccion_venta','cambios',jsonb_build_array(jsonb_build_object('movimientoId',mov.id))))) for update loop
  update public.cierres_caja set metadata=c.metadata||jsonb_build_object('eventos',coalesce(c.metadata->'eventos','[]')||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id',gen_random_uuid(),'tipo','correccion_venta','transferencia',result,'ref',label,'pedidoNumero',s.numero,'cambios',jsonb_build_array(chg),'efectivo',cash_delta,'motivo',reason,
   'usuarioId',auth.uid(),'usuario',actor,'fecha',dia,'hora',hora_txt,'instante',stamp)))) where id=c.id;
 end loop;

 perform business_internal.validate_security_amounts();
 set constraints all immediate;
 update public.business_revision set revision=rev+1,updated_at=now() where id;
 response_value=jsonb_build_object('revision',rev+1,'operation','transfer.correct','pendiente',due);
 insert into business_internal.mutation_receipts(request_id,user_id,revision,created_at,response,operation,request_hash) values(correct_transfer.request_id,auth.uid(),rev+1,now(),response_value,'transfer.correct',fingerprint);
 perform set_config('peuser.transfer_correct','',true);perform set_config('peuser.operation','',true);perform set_config('peuser.request_id','',true);perform set_config('peuser.operation_context','',true);
 return response_value;
end $$;
revoke all on function public.correct_transfer(jsonb,uuid) from public,anon;
grant execute on function public.correct_transfer(jsonb,uuid) to authenticated;
