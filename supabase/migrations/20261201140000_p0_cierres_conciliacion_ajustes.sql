-- P0 · R28 + R30 + R31 (D13, D14): ajustes de rendición, conciliación de transferencias y estados de transferencia,
-- diseñados como UN solo mecanismo: el historial append-only cierres_caja.metadata.eventos.
--
-- Tres mecanismos distintos, ninguno toca el cierre original ni las operaciones comerciales:
--   1) ajuste de rendición (op cash.adjust): corrige lo declarado o entregado físicamente (efectivo contado, cheques
--      físicos). Solo Dueño y Administrador general, con motivo. No modifica ventas, pagos, stock ni cuentas corrientes.
--      Si el cierre ya estaba controlado queda pendiente de un nuevo control explícito (sin segunda firma ni umbral).
--   2) corrección de operación comercial: usa la anulación auditada y la compensación existentes (P0 anulaciones).
--   3) conciliación (op transfer.verify sobre un turno ya rendido): evento «conciliacion» vinculado al cierre original
--      cuando una transferencia se acredita (o se rechaza) después del corte.
--
-- Efectivo (convención vigente: ingresos y egresos positivos; diferencia = contado − esperado):
--   esperado             = fondo + ingresos en efectivo − egresos en efectivo        (NO cambia con un ajuste)
--   contado corregido    = contado original + Σ ajustes de rendición de efectivo
--   diferencia corregida = contado corregido − esperado
--
-- Transferencias: pendiente → acreditada | acreditada con diferencia | rechazada. Una diferencia de importe NO genera
-- deuda; queda visible hasta resolverse (op transfer.resolve). Un rechazo exige motivo y conserva la lógica de deuda
-- existente. Las transiciones son de una sola vez (no hay marcha atrás), lo que impide duplicar acreditaciones o deudas.

-- 1) Permiso nuevo y protección de los permisos de crédito/cierre.
update public.roles set acciones=array_append(acciones,'cajaAjustarRendicion') where id in('admin_general','dueno') and not('cajaAjustarRendicion'=any(acciones));
create or replace function business_internal.protect_credit_permissions() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then return new;end if;
 if new.id not in('dueno','admin_general') and (new.acciones && array['ctaCteLimite','ctaCteExceder','cajaAjustarRendicion']::text[]) then
  raise exception 'Fijar el límite de cuenta corriente, autorizar excesos y ajustar rendiciones es exclusivo del Dueño y del Administrador general.' using errcode='42501';
 end if;
 return new;
end $$;
update public.roles set acciones=array_remove(acciones,'cajaAjustarRendicion') where id not in('dueno','admin_general') and 'cajaAjustarRendicion'=any(acciones);

-- 2) Valor vigente de un campo de la rendición = original + ajustes anteriores.
create or replace function business_internal.cierre_effective(old_row jsonb,campo text) returns numeric
language sql stable security definer set search_path='' as $$
 select case campo when 'efectivo' then coalesce((old_row->>'contado')::numeric,0)
                   when 'cheques_monto' then coalesce((old_row->'metadata'->'chequesContado'->>'monto')::numeric,0)
                   else coalesce((old_row->'metadata'->'chequesContado'->>'cantidad')::numeric,0) end
  + coalesce((select sum((e->>'diferencia')::numeric) from jsonb_array_elements(coalesce(old_row->'metadata'->'eventos','[]'::jsonb)) e where e->>'tipo'='ajuste_rendicion' and e->>'campo'=campo),0)
$$;
revoke all on function business_internal.cierre_effective(jsonb,text) from public,anon,authenticated;

-- 3) Guard de eventos del cierre. Reconstruye el registro de forma autoritativa: el cliente solo propone el contenido del
--    evento; los valores calculados, el usuario y la fecha los fija el servidor.
create or replace function business_internal.guard_cierre_event(op text,old_row jsonb,new_row jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare old_events jsonb=coalesce(old_row->'metadata'->'eventos','[]'::jsonb);new_events jsonb=coalesce(new_row->'metadata'->'eventos','[]'::jsonb);
 n_old integer;n_new integer;ev jsonb;built jsonb;added jsonb='[]'::jsonb;actor text;rol text;campo text;previous numeric;nuevo numeric;reason text;
 mov record;md jsonb;result jsonb;idx integer;stamp text;clock text;
begin
 select nombre,rol_id into actor,rol from public.perfiles where id=auth.uid() and activo;
 if actor is null then raise exception 'Cuenta no habilitada.' using errcode='42501';end if;
 n_old=jsonb_array_length(old_events);
 if jsonb_typeof(new_events)<>'array' then raise exception 'El historial de la rendición es inválido.' using errcode='22023';end if;
 n_new=jsonb_array_length(new_events);
 -- El historial anterior no se modifica: el nuevo es el anterior más eventos agregados al final.
 if n_new<=n_old or (select coalesce(jsonb_agg(e order by i),'[]'::jsonb) from jsonb_array_elements(new_events) with ordinality t(e,i) where i<=n_old) is distinct from old_events then
  raise exception 'El historial de la rendición solo admite agregar eventos; no se modifica ni se elimina.' using errcode='42501';
 end if;
 stamp=to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','DD/MM/YYYY');clock=to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','HH24:MI');
 result=old_row;
 if op='cash.adjust' then
  if n_new<>n_old+1 then raise exception 'Cada ajuste de rendición se registra por separado.' using errcode='22023';end if;
  if not public.business_can('cajaAjustarRendicion') or rol not in('dueno','admin_general') then raise exception 'Solo el Dueño o el Administrador general pueden ajustar una rendición.' using errcode='42501';end if;
  ev=new_events->(n_new-1);
  if ev->>'tipo' is distinct from 'ajuste_rendicion' then raise exception 'El evento no es un ajuste de rendición.' using errcode='42501';end if;
  campo=ev->>'campo';
  if campo is null or campo not in('efectivo','cheques_monto','cheques_cantidad') then raise exception 'El campo a ajustar no es válido.' using errcode='22023';end if;
  reason=btrim(coalesce(ev->>'motivo',''));
  if length(reason)<10 then raise exception 'El ajuste de rendición exige un motivo (mínimo 10 caracteres).' using errcode='22023';end if;
  if length(reason)>500 then raise exception 'El motivo es demasiado largo.' using errcode='22023';end if;
  begin nuevo=(ev->>'nuevo')::numeric;exception when others then raise exception 'El importe del ajuste es inválido.' using errcode='22023';end;
  if not business_internal.finite_amount(nuevo) or nuevo<0 then raise exception 'El importe del ajuste es inválido.' using errcode='22023';end if;
  if campo='cheques_cantidad' and nuevo<>trunc(nuevo) then raise exception 'La cantidad de cheques debe ser un número entero.' using errcode='22023';end if;
  previous=business_internal.cierre_effective(old_row,campo);
  if nuevo=previous then raise exception 'El ajuste no cambia el valor declarado.' using errcode='22023';end if;
  built=jsonb_build_object('id',gen_random_uuid(),'tipo','ajuste_rendicion','campo',campo,'anterior',previous,'nuevo',nuevo,'diferencia',round(nuevo-previous,2),'motivo',reason,
   'usuarioId',auth.uid(),'usuario',actor,'fecha',stamp,'hora',clock,'instante',clock_timestamp());
  md=coalesce(old_row->'metadata','{}'::jsonb);
  if old_row->>'estado'='controlado' then
   -- Un cierre ya controlado vuelve a quedar pendiente de un nuevo control explícito; el control anterior se conserva en el evento.
   built=built||jsonb_build_object('controlPrevio',jsonb_build_object('controladoPor',old_row->>'controlado_por','fechaControl',old_row->>'fecha_control','recontado',old_row->'recontado',
     'obsControl',md->'obsControl','diferenciaControl',md->'diferenciaControl','controladoPorId',md->'controladoPorId','controladoEn',md->'controladoEn','verificacion',md->'verificacion'));
   md=md-'obsControl'-'diferenciaControl'-'controladoPorId'-'controladoEn'-'verificacion';
   result=result||jsonb_build_object('estado','pendiente_control','controlado_por',null,'fecha_control',null,'recontado',null);
  elsif old_row->>'estado'<>'pendiente_control' then raise exception 'Solo se ajusta una rendición pendiente de control o controlada.' using errcode='22023';
  end if;
  added=jsonb_build_array(built);
  result=jsonb_set(result,'{metadata}',md||jsonb_build_object('eventos',old_events||added));
  return result;
 elsif op='transfer.verify' then
  -- Conciliación: la transferencia se acredita o se rechaza después del corte. Todos los eventos agregados son de conciliación.
  md=coalesce(old_row->'metadata','{}'::jsonb);
  for idx in n_old..n_new-1 loop
   ev=new_events->idx;
   if ev->>'tipo' is distinct from 'conciliacion' then raise exception 'Verificar una transferencia solo agrega eventos de conciliación al cierre.' using errcode='42501';end if;
   select x.before_value b,x.after_value a into mov from business_internal.changed_records('movimientos_caja') x where x.record_id=ev->>'movimientoId';
   if mov.b is null or mov.b->>'acreditacion' is distinct from 'pendiente' or mov.a->>'acreditacion' not in('acreditada','rechazada') then
    raise exception 'La conciliación exige una transferencia que se resolvió en esta misma operación.' using errcode='42501';
   end if;
   if not (md->'detalleCierre'->'rows' @> jsonb_build_array(jsonb_build_object('sourceId',ev->>'movimientoId'))) then raise exception 'La transferencia no pertenece a este cierre.' using errcode='42501';end if;
   if exists(select 1 from jsonb_array_elements(old_events||added) e where e->>'tipo'='conciliacion' and e->>'movimientoId'=ev->>'movimientoId') then raise exception 'La transferencia ya fue conciliada en este cierre.' using errcode='23505';end if;
   built=jsonb_build_object('id',gen_random_uuid(),'tipo','conciliacion','movimientoId',ev->>'movimientoId',
    'estado',case when mov.a->>'acreditacion'='rechazada' then 'rechazada' when mov.a->'metadata'?'diferencia' then 'acreditada_con_diferencia' else 'acreditada' end,
    'importeDeclarado',(mov.a->>'monto')::numeric,
    'importeRecibido',case when mov.a->>'acreditacion'='rechazada' then 0 else coalesce((mov.a->'metadata'->'diferencia'->>'recibido')::numeric,(mov.a->>'monto')::numeric) end,
    'diferencia',case when mov.a->>'acreditacion'='rechazada' then -(mov.a->>'monto')::numeric else coalesce((mov.a->'metadata'->'diferencia'->>'diferencia')::numeric,0) end,
    'motivo',coalesce(mov.a->'metadata'->'diferencia'->>'motivo',mov.a->'metadata'->>'motivoRechazo'),
    'usuarioId',auth.uid(),'usuario',actor,'fecha',stamp,'hora',clock,'instante',clock_timestamp());
   added=added||jsonb_build_array(built);
  end loop;
  return jsonb_set(old_row,'{metadata}',md||jsonb_build_object('eventos',old_events||added));
 end if;
 raise exception 'La operación % no puede modificar un cierre.',op using errcode='42501';
end $$;
revoke all on function business_internal.guard_cierre_event(text,jsonb,jsonb) from public,anon,authenticated;

-- 4) Resultado de la verificación de una transferencia: diferencia de importe vs. rechazo (D14).
create or replace function business_internal.transfer_outcome(old_row jsonb,new_row jsonb,actor text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare md jsonb=coalesce(new_row->'metadata','{}'::jsonb);dif jsonb;declared numeric=(old_row->>'monto')::numeric;received numeric;reason text;
begin
 if new_row->>'acreditacion'='rechazada' then
  if md?'diferencia' then raise exception 'Una transferencia rechazada no registra diferencia de importe.' using errcode='22023';end if;
  reason=btrim(coalesce(md->>'motivoRechazo',''));
  if length(reason)<10 then raise exception 'El rechazo de una transferencia exige un motivo (mínimo 10 caracteres).' using errcode='22023';end if;
  if length(reason)>500 then raise exception 'El motivo es demasiado largo.' using errcode='22023';end if;
  return jsonb_set(new_row,'{metadata}',md||jsonb_build_object('motivoRechazo',reason));
 end if;
 if md?'motivoRechazo' then raise exception 'Una transferencia acreditada no lleva motivo de rechazo.' using errcode='22023';end if;
 dif=md->'diferencia';
 if dif is null or dif='null'::jsonb then return new_row;end if;
 if jsonb_typeof(dif)<>'object' then raise exception 'La diferencia de importe es inválida.' using errcode='22023';end if;
 begin received=(dif->>'recibido')::numeric;exception when others then raise exception 'El importe recibido es inválido.' using errcode='22023';end;
 if not business_internal.finite_amount(received) or received<0 then raise exception 'El importe recibido es inválido.' using errcode='22023';end if;
 if round(received,2)=round(declared,2) then raise exception 'El importe recibido coincide con el declarado: no hay diferencia.' using errcode='22023';end if;
 reason=btrim(coalesce(dif->>'motivo',''));
 if length(reason)<10 then raise exception 'La diferencia de importe exige un motivo (mínimo 10 caracteres).' using errcode='22023';end if;
 if length(reason)>500 then raise exception 'El motivo es demasiado largo.' using errcode='22023';end if;
 dif=jsonb_build_object('declarado',declared,'recibido',received,'diferencia',round(received-declared,2),'motivo',reason,'estado','abierta','registradaPor',actor,'registradaPorId',auth.uid(),
  'fecha',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','DD/MM/YYYY'),'instante',clock_timestamp(),'historial','[]'::jsonb);
 return jsonb_set(new_row,'{metadata}',md||jsonb_build_object('diferencia',dif));
end $$;
revoke all on function business_internal.transfer_outcome(jsonb,jsonb,text) from public,anon,authenticated;

-- 5) Resolución explícita de una diferencia: aceptación auditada, corrección de operación (referencia) o reclamo.
--    No genera movimientos de caja ni deuda: solo deja constancia del estado y quién lo resolvió.
create or replace function business_internal.transfer_resolve(old_row jsonb,new_row jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o jsonb=business_internal.record_value(old_row);v jsonb=business_internal.record_value(new_row);od jsonb=old_row->'metadata'->'diferencia';nd jsonb=new_row->'metadata'->'diferencia';
 actor text;rol text;resolution text;reason text;state text;entry jsonb;
begin
 select nombre,rol_id into actor,rol from public.perfiles where id=auth.uid() and activo;
 if actor is null or rol not in('dueno','admin_general') or not public.business_can('verificarTransferencias') then raise exception 'Solo el Dueño o el Administrador general resuelven una diferencia de transferencia.' using errcode='42501';end if;
 if od is null or od->>'estado' not in('abierta','en_reclamo') then raise exception 'La transferencia no tiene una diferencia abierta.' using errcode='22023';end if;
 if (v-'metadata') is distinct from (o-'metadata') or (coalesce(v->'metadata','{}')-'diferencia') is distinct from (coalesce(o->'metadata','{}')-'diferencia') then raise exception 'Resolver no permite cambiar el cobro original.' using errcode='42501';end if;
 -- El upsert del cliente ejecuta el guard dos veces (BEFORE INSERT y BEFORE UPDATE): si esta transacción ya procesó la resolución, no se repite.
 if jsonb_array_length(coalesce(nd->'historial','[]'::jsonb))=jsonb_array_length(coalesce(od->'historial','[]'::jsonb))+1 and nd->'historial'->-1->>'usuarioId'=auth.uid()::text and (nd->'historial'->-1->>'instante')::timestamptz=now() then return new_row;end if;
 resolution=nd->>'resolucion';
 if resolution is null or resolution not in('aceptada','corregida','en_reclamo') then raise exception 'La resolución no es válida.' using errcode='22023';end if;
 if resolution='en_reclamo' and coalesce((od->>'diferencia')::numeric,0)>=0 then raise exception 'Solo se reclama un faltante: un sobrante no genera deuda.' using errcode='22023';end if;
 state=case when resolution='en_reclamo' then 'en_reclamo' else 'resuelta' end;
 if od->>'estado'='en_reclamo' and resolution='en_reclamo' then raise exception 'La diferencia ya está en reclamo.' using errcode='22023';end if;
 reason=btrim(coalesce(nd->>'motivoResolucion',''));
 if length(reason)<10 then raise exception 'La resolución exige un motivo (mínimo 10 caracteres).' using errcode='22023';end if;
 if length(reason)>500 then raise exception 'El motivo es demasiado largo.' using errcode='22023';end if;
 entry=jsonb_build_object('estado',state,'resolucion',resolution,'motivo',reason,'referencia',left(coalesce(nd->>'referenciaCorreccion',''),100),'usuarioId',auth.uid(),'usuario',actor,
  'fecha',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','DD/MM/YYYY'),'instante',now());
 return jsonb_set(old_row,'{metadata}',coalesce(old_row->'metadata','{}'::jsonb)||jsonb_build_object('diferencia',od||jsonb_build_object('estado',state,'resolucion',resolution,'historial',coalesce(od->'historial','[]'::jsonb)||jsonb_build_array(entry))));
end $$;
revoke all on function business_internal.transfer_resolve(jsonb,jsonb) from public,anon,authenticated;

-- 6) Conexión con el catálogo de operaciones y con los guards existentes (parches idempotentes sobre el código vigente).
do $migration$
declare src text;args text;
 -- 6a) Operaciones nuevas y tablas que pueden tocar.
 old_perm text:=$p$ when 'transfer.verify' then array['verificarTransferencias']$p$;
begin
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='authorize_operation';
 if position('''cash.adjust''' in src)=0 then
  if position(old_perm in src)=0 then raise exception 'authorize_operation no tiene la forma esperada';end if;
  execute replace(src,old_perm,old_perm||chr(10)||' when ''transfer.resolve'' then array[''verificarTransferencias'']'||chr(10)||' when ''cash.adjust'' then array[''cajaAjustarRendicion'']');
 end if;

 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='operation_table_allowed';
 if position('"cash.adjust"' in src)=0 then
  if position('"transfer.verify":["movimientos_caja",' in src)=0 then raise exception 'operation_table_allowed no tiene la forma esperada';end if;
  src=replace(src,'"transfer.verify":["movimientos_caja",','"cash.adjust":["cierres_caja"],"transfer.resolve":["movimientos_caja"],"transfer.verify":["cierres_caja","movimientos_caja",');
  execute src;
 end if;

 -- 6b) guard_cash_record: los cierres ya rendidos admiten ajustes y conciliaciones (eventos) además de la aprobación final.
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='guard_cash_record';
 if position('guard_cierre_event' in src)=0 then
  if position(E'  else\n   if op<>''cash.approve'' or old_row->>''estado''<>''pendiente_control''' in src)=0 then raise exception 'guard_cash_record no tiene la forma esperada';end if;
  src=replace(src,E'  else\n   if op<>''cash.approve'' or old_row->>''estado''<>''pendiente_control''',E'  else\n   if op in(''cash.adjust'',''transfer.verify'') then return business_internal.guard_cierre_event(op,old_row,new_row);end if;\n   if op<>''cash.approve'' or old_row->>''estado''<>''pendiente_control''');
  execute src;
 end if;

 -- 6c) guard_critical_record: resultado de la transferencia (diferencia / rechazo) y resolución de diferencias.
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='guard_critical_record';
 if position('transfer_outcome' in src)=0 then
  if position('-array[''verificadoPor'',''verificadoPorId'',''fechaVerificacion'',''horaVerificacion'',''verificadoEn'']) is distinct from' in src)=0 then raise exception 'guard_critical_record (metadata de verificación) no tiene la forma esperada';end if;
  src=replace(src,'-array[''verificadoPor'',''verificadoPorId'',''fechaVerificacion'',''horaVerificacion'',''verificadoEn'']) is distinct from','-array[''verificadoPor'',''verificadoPorId'',''fechaVerificacion'',''horaVerificacion'',''verificadoEn'',''diferencia'',''motivoRechazo'']) is distinct from');
  if position('-array[''verificadoPor'',''verificadoPorId'',''fechaVerificacion'',''horaVerificacion'',''verificadoEn'']) then raise exception ''Verificar no permite cambiar el cobro original.''' in src)>0 then
   src=replace(src,'-array[''verificadoPor'',''verificadoPorId'',''fechaVerificacion'',''horaVerificacion'',''verificadoEn'']) then raise exception ''Verificar no permite cambiar el cobro original.''','-array[''verificadoPor'',''verificadoPorId'',''fechaVerificacion'',''horaVerificacion'',''verificadoEn'',''diferencia'',''motivoRechazo'']) then raise exception ''Verificar no permite cambiar el cobro original.''');
  else raise exception 'guard_critical_record (cierre de la verificación) no tiene la forma esperada';end if;
  if position('La transferencia ya fue resuelta o el estado es inválido.'' using errcode=''22023'';end if;' in src)=0 then raise exception 'guard_critical_record (transición) no tiene la forma esperada';end if;
  src=replace(src,'La transferencia ya fue resuelta o el estado es inválido.'' using errcode=''22023'';end if;','La transferencia ya fue resuelta o el estado es inválido.'' using errcode=''22023'';end if;'||chr(10)||'   new_row=business_internal.transfer_outcome(old_row,new_row,actor);');
  if position('  if model_table=''movimientos_caja'' and op=''transfer.verify'' then' in src)=0 then raise exception 'guard_critical_record (rama de transferencias) no tiene la forma esperada';end if;
  src=replace(src,'  if model_table=''movimientos_caja'' and op=''transfer.verify'' then','  if model_table=''movimientos_caja'' and op=''transfer.resolve'' then return business_internal.transfer_resolve(old_row,new_row);end if;'||chr(10)||'  if model_table=''movimientos_caja'' and op=''transfer.verify'' then');
  execute src;
 end if;

 -- 6d) validate_payment_links: la resolución de una diferencia no es una acreditación nueva.
 select p.prosrc into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
 if position('transfer.resolve' in src)=0 then
  if position('if operation<>''transfer.verify'' or not public.business_can(''verificarTransferencias'')' in src)=0 then raise exception 'validate_payment_links (acreditación) no tiene la forma esperada';end if;
  src=replace(src,'if operation<>''transfer.verify'' or not public.business_can(''verificarTransferencias'')','if operation not in(''transfer.verify'',''transfer.resolve'') or not public.business_can(''verificarTransferencias'')');
  select pg_get_function_identity_arguments(p.oid) into args from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
  execute format('create or replace function business_internal.validate_payment_links(%s) returns void language plpgsql security definer set search_path to %L as %L',args,'',src);
 end if;
end $migration$;

-- 6e) guard_critical_record: los ajustes y las conciliaciones son la única forma de tocar un cierre ya aprobado, y
--     guard_cierre_event reconstruye el registro de forma autoritativa (conserva la rendición original).
do $migration$
declare src text;
 a1 text:=$p$if old_row->>'estado'='controlado' and v is distinct from o then raise exception 'El cierre aprobado es inmutable.' using errcode='42501';end if;$p$;
 b1 text:=$p$if old_row->>'estado'='controlado' and v is distinct from o and op not in('cash.adjust','transfer.verify') then raise exception 'El cierre aprobado es inmutable.' using errcode='42501';end if;$p$;
 a2 text:=$p$if new_row->>'estado'='controlado' or (new_row->>'controlado_por') is not null or (new_row->>'fecha_control') is not null then$p$;
 b2 text:=$p$if op not in('cash.adjust','transfer.verify') and (new_row->>'estado'='controlado' or (new_row->>'controlado_por') is not null or (new_row->>'fecha_control') is not null) then$p$;
begin
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='guard_critical_record';
 if position(b1 in src)>0 then return;end if;
 if position(a1 in src)=0 or position(a2 in src)=0 then raise exception 'guard_critical_record (cierres) no tiene la forma esperada';end if;
 execute replace(replace(src,a1,b1),a2,b2);
end $migration$;

-- 6f) validate_cash_operation: una transferencia acreditada con diferencia entra al turno abierto por el importe
--     efectivamente recibido (el cobro original conserva el importe declarado).
do $migration$
declare src text;
 a text:=$p$id_value=v->'metadata'->>'movimientoId';source_kind='cobro';select to_jsonb(m) into source_value from public.movimientos_caja m where id=id_value;expected_value=(source_value->>'monto')::numeric;$p$;
 b text:=$p$id_value=v->'metadata'->>'movimientoId';source_kind='cobro';select to_jsonb(m) into source_value from public.movimientos_caja m where id=id_value;expected_value=coalesce(case when coalesce((v->'metadata'->>'acreditacionEvento')::boolean,false) then (source_value->'metadata'->'diferencia'->>'recibido')::numeric end,(source_value->>'monto')::numeric);$p$;
begin
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_cash_operation';
 if position(b in src)>0 then return;end if;
 if position(a in src)=0 then raise exception 'validate_cash_operation no tiene la forma esperada';end if;
 execute replace(src,a,b);
end $migration$;
