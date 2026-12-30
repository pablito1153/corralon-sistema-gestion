-- 21/12/2026 · Revertir la acreditación de una transferencia (decisión del cliente).
-- Solo el Dueño, con motivo (10 a 500 caracteres). La transferencia vuelve a «pendiente de acreditar»: después se puede
-- volver a acreditar o marcar «No impactó». No se revierte una acreditada con diferencia (tiene su propio circuito).
-- Si la transferencia había quedado «A acreditar» en un turno ya rendido y se concilió después, ese cierre recibe un
-- evento «reversion» (el cierre vuelve a mostrarla sin impactar y admite una nueva conciliación).
-- Cada reversión queda en metadata.reversiones del movimiento (quién, cuándo, por qué y quién la había acreditado).
-- Parches idempotentes sobre el código vigente, como las migraciones P0.

create or replace function business_internal.transfer_revert(old_row jsonb,new_row jsonb,actor text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare rol text;om jsonb=coalesce(old_row->'metadata','{}'::jsonb);nm jsonb=coalesce(new_row->'metadata','{}'::jsonb);
 o jsonb=business_internal.record_value(old_row);v jsonb=business_internal.record_value(new_row);
 old_list jsonb;new_list jsonb;reason text;
 verif text[]=array['verificadoPor','verificadoPorId','fechaVerificacion','horaVerificacion','verificadoEn','reversiones'];
begin
 select rol_id into rol from public.perfiles where id=auth.uid() and activo;
 if rol is distinct from 'dueno' then raise exception 'Solo el Dueño puede revertir una acreditación.' using errcode='42501';end if;
 if old_row->>'acreditacion' is distinct from 'acreditada' or new_row->>'acreditacion' is distinct from 'pendiente' then
  raise exception 'Solo se revierte una transferencia acreditada, y vuelve a pendiente de acreditar.' using errcode='22023';end if;
 if om ? 'diferencia' then raise exception 'Una transferencia acreditada con diferencia no se revierte: resolvé la diferencia.' using errcode='22023';end if;
 if (v-array['acreditacion','metadata']) is distinct from (o-array['acreditacion','metadata']) or (nm-verif) is distinct from (om-verif) then
  raise exception 'Revertir no permite cambiar el cobro original.' using errcode='42501';end if;
 old_list=coalesce(om->'reversiones','[]'::jsonb);new_list=coalesce(nm->'reversiones','[]'::jsonb);
 if jsonb_typeof(new_list)<>'array' or jsonb_array_length(new_list)<>jsonb_array_length(old_list)+1 then raise exception 'La reversión necesita su motivo.' using errcode='22023';end if;
 reason=btrim(coalesce(new_list->-1->>'motivo',''));
 if length(reason)<10 then raise exception 'Revertir una acreditación exige un motivo (mínimo 10 caracteres).' using errcode='22023';end if;
 if length(reason)>500 then raise exception 'El motivo es demasiado largo.' using errcode='22023';end if;
 -- El registro lo arma el servidor: quién revierte, cuándo y quién la había acreditado.
 return jsonb_set(new_row,'{metadata}',(om-verif)||jsonb_build_object('reversiones',old_list||jsonb_build_array(jsonb_build_object(
  'motivo',reason,'usuario',actor,'usuarioId',auth.uid(),'instante',clock_timestamp(),
  'fecha',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','DD/MM/YYYY'),
  'hora',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','HH24:MI'),
  'acreditadaPor',om->>'verificadoPor','fechaAcreditacion',om->>'fechaVerificacion'))));
end $$;
revoke all on function business_internal.transfer_revert(jsonb,jsonb,text) from public,anon,authenticated;

do $migration$
declare src text;args text;
begin
 -- 1) Operación nueva: requiere verificarTransferencias (y el guard exige además el rol Dueño).
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='authorize_operation';
 if position('transfer.revert' in src)=0 then
  if position($p$ when 'transfer.verify' then array['verificarTransferencias']$p$ in src)=0 then raise exception 'authorize_operation no tiene la forma esperada';end if;
  execute replace(src,$p$ when 'transfer.verify' then array['verificarTransferencias']$p$,$p$ when 'transfer.verify' then array['verificarTransferencias']$p$||chr(10)||$p$ when 'transfer.revert' then array['verificarTransferencias']$p$);
 end if;

 -- 2) Tablas que puede tocar.
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='operation_table_allowed';
 if position('"transfer.revert"' in src)=0 then
  if position('"transfer.verify":["cierres_caja",' in src)=0 then raise exception 'operation_table_allowed no tiene la forma esperada';end if;
  execute replace(src,'"transfer.verify":["cierres_caja",','"transfer.revert":["cierres_caja","movimientos_caja","venta_pagos","pedido_venta_pagos","acopio_pagos"],"transfer.verify":["cierres_caja",');
 end if;

 -- 3) guard_cash_record: un cierre rendido admite el evento de reversión.
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='guard_cash_record';
 if position('transfer.revert' in src)=0 then
  if position($p$   if op in('cash.adjust','transfer.verify') then return business_internal.guard_cierre_event(op,old_row,new_row);end if;$p$ in src)=0 then raise exception 'guard_cash_record no tiene la forma esperada';end if;
  execute replace(src,$p$   if op in('cash.adjust','transfer.verify') then return business_internal.guard_cierre_event(op,old_row,new_row);end if;$p$,$p$   if op in('cash.adjust','transfer.verify','transfer.revert') then return business_internal.guard_cierre_event(op,old_row,new_row);end if;$p$);
 end if;

 -- 4) guard_critical_record: transición acreditada → pendiente del movimiento y de su recibo.
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='guard_critical_record';
 if position('transfer_revert' in src)=0 then
  src=replace(src,E'\r','');
  if position($p$  if model_table='movimientos_caja' and op='transfer.verify' then$p$ in src)=0
   or position($p$op not in('cash.adjust','transfer.verify')$p$ in src)=0
   or position($p$if op not in('sale.collect','sale.return','transfer.verify','delivery.edit')$p$ in src)=0 then raise exception 'guard_critical_record no tiene la forma esperada';end if;
  src=replace(src,$p$  if model_table='movimientos_caja' and op='transfer.verify' then$p$,
   $p$  if model_table='movimientos_caja' and op='transfer.revert' then return business_internal.transfer_revert(old_row,new_row,actor);end if;
  if model_table in('venta_pagos','pedido_venta_pagos','acopio_pagos') and op='transfer.revert' then
   if coalesce(old_row->>'acreditacion',old_row->'metadata'->>'acreditacion') is distinct from 'acreditada' or coalesce(new_row->>'acreditacion',new_row->'metadata'->>'acreditacion') is distinct from 'pendiente'
    or (v-array['metadata','acreditacion','referencia']) is distinct from (o-array['metadata','acreditacion','referencia'])
    or (coalesce(v->'metadata','{}')-array['acreditacion','referencia','verificadoPor','verificadoPorId','fechaVerificacion','horaVerificacion','verificadoEn']) is distinct from
       (coalesce(o->'metadata','{}')-array['acreditacion','referencia','verificadoPor','verificadoPorId','fechaVerificacion','horaVerificacion','verificadoEn']) then
    raise exception 'Revertir solo devuelve el recibo a pendiente de acreditar.' using errcode='42501';end if;
   return jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')-array['verificadoPor','verificadoPorId','fechaVerificacion','horaVerificacion','verificadoEn']);
  end if;
  if model_table='movimientos_caja' and op='transfer.verify' then$p$);
  src=replace(src,$p$op not in('cash.adjust','transfer.verify')$p$,$p$op not in('cash.adjust','transfer.verify','transfer.revert')$p$);
  src=replace(src,$p$if op not in('sale.collect','sale.return','transfer.verify','delivery.edit')$p$,$p$if op not in('sale.collect','sale.return','transfer.verify','transfer.revert','delivery.edit')$p$);
  execute src;
 end if;

 -- 5) guard_cierre_event: evento «reversion» y nueva conciliación permitida después de una reversión.
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='guard_cierre_event';
 if position('transfer.revert' in src)=0 then
  src=replace(src,E'\r','');
  if position($p$ elsif op='transfer.verify' then$p$ in src)=0
   or position($p$if exists(select 1 from jsonb_array_elements(old_events||added) e where e->>'tipo'='conciliacion' and e->>'movimientoId'=ev->>'movimientoId') then raise exception 'La transferencia ya fue conciliada en este cierre.' using errcode='23505';end if;$p$ in src)=0 then
   raise exception 'guard_cierre_event no tiene la forma esperada';end if;
  src=replace(src,$p$if exists(select 1 from jsonb_array_elements(old_events||added) e where e->>'tipo'='conciliacion' and e->>'movimientoId'=ev->>'movimientoId') then raise exception 'La transferencia ya fue conciliada en este cierre.' using errcode='23505';end if;$p$,
   $p$if (select count(*) filter (where e->>'tipo'='conciliacion')-count(*) filter (where e->>'tipo'='reversion') from jsonb_array_elements(old_events||added) e where e->>'movimientoId'=ev->>'movimientoId')>0 then raise exception 'La transferencia ya fue conciliada en este cierre.' using errcode='23505';end if;$p$);
  src=replace(src,$p$ elsif op='transfer.verify' then$p$,
   $p$ elsif op='transfer.revert' then
  -- Reversión de una acreditación ya conciliada en este cierre: solo agrega eventos «reversion».
  if rol is distinct from 'dueno' then raise exception 'Solo el Dueño puede revertir una acreditación.' using errcode='42501';end if;
  md=coalesce(old_row->'metadata','{}'::jsonb);
  for idx in n_old..n_new-1 loop
   ev=new_events->idx;
   if ev->>'tipo' is distinct from 'reversion' then raise exception 'Revertir una acreditación solo agrega eventos de reversión al cierre.' using errcode='42501';end if;
   select x.before_value b,x.after_value a into mov from business_internal.changed_records('movimientos_caja') x where x.record_id=ev->>'movimientoId';
   if mov.b is null or mov.b->>'acreditacion' is distinct from 'acreditada' or mov.a->>'acreditacion' is distinct from 'pendiente' then
    raise exception 'La reversión exige una transferencia que se revirtió en esta misma operación.' using errcode='42501';end if;
   if (select count(*) filter (where e->>'tipo'='conciliacion')-count(*) filter (where e->>'tipo'='reversion') from jsonb_array_elements(old_events||added) e where e->>'movimientoId'=ev->>'movimientoId')<>1 then
    raise exception 'La transferencia no tiene una conciliación vigente en este cierre.' using errcode='22023';end if;
   built=jsonb_build_object('id',gen_random_uuid(),'tipo','reversion','movimientoId',ev->>'movimientoId',
    'importe',(mov.a->>'monto')::numeric,'motivo',mov.a->'metadata'->'reversiones'->-1->>'motivo',
    'usuarioId',auth.uid(),'usuario',actor,'fecha',stamp,'hora',clock,'instante',clock_timestamp());
   added=added||jsonb_build_array(built);
  end loop;
  return jsonb_set(old_row,'{metadata}',md||jsonb_build_object('eventos',old_events||added));
 elsif op='transfer.verify' then$p$);
  execute src;
 end if;

 -- 6) validate_payment_links: revertir también cambia una acreditación y su recibo la refleja.
 select p.prosrc into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
 if position('transfer.revert' in src)=0 then
  src=replace(src,E'\r','');
  if position($p$if operation not in('transfer.verify','transfer.resolve') or not public.business_can('verificarTransferencias')$p$ in src)=0
   or position($p$   elsif operation='transfer.verify' then$p$ in src)=0 then raise exception 'validate_payment_links no tiene la forma esperada';end if;
  src=replace(src,$p$if operation not in('transfer.verify','transfer.resolve') or not public.business_can('verificarTransferencias')$p$,$p$if operation not in('transfer.verify','transfer.resolve','transfer.revert') or not public.business_can('verificarTransferencias')$p$);
  src=replace(src,$p$   elsif operation='transfer.verify' then$p$,$p$   elsif operation in('transfer.verify','transfer.revert') then$p$);
  select pg_get_function_identity_arguments(p.oid) into args from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
  execute format('create or replace function business_internal.validate_payment_links(%s) returns void language plpgsql security definer set search_path to %L as %L',args,'',src);
 end if;
end $migration$;
