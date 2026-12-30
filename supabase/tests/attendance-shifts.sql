-- Explicit outer transaction: every write is unconditionally rolled back.
begin;
do $qa$
declare owner_id uuid; prefix text='qa-attendance-'||gen_random_uuid()::text; employee text; branch text; h jsonb; local_now timestamp; shift text; other_shift text; before_data jsonb; data jsonb; cfg jsonb; row_data jsonb; changes jsonb; revision bigint; rejected integer=0; matrix integer=0; stamp jsonb; result jsonb; item record;
begin
 select id into owner_id from public.perfiles where rol_id='dueno' and activo limit 1;perform set_config('request.jwt.claim.sub',owner_id::text,true);before_data=public.load_business_data();employee=prefix||'-employee';branch=prefix||'-branch';
 begin
  h='{"mananaDesde":"08:00","mananaHasta":"12:00","tardeDesde":"16:00","tardeHasta":"20:00","sabadoDesde":"09:00","sabadoHasta":"13:00","toleranciaMin":15}';
  for item in select * from (values
   ('2026-10-15 07:59:00'::timestamp,'mañana',false),('2026-10-15 08:00:00','mañana',true),('2026-10-15 11:59:59','mañana',true),('2026-10-15 12:00:00','mañana',false),('2026-10-15 09:00:00','tarde',false),('2026-10-15 16:00:00','tarde',true),('2026-10-15 19:59:59','tarde',true),('2026-10-15 20:00:00','tarde',false),('2026-10-15 17:00:00','mañana',false),('2026-10-17 08:30:00','mañana',false),('2026-10-17 12:30:00','mañana',true),('2026-10-17 16:30:00','tarde',false),('2026-10-18 09:30:00','mañana',false),('2026-10-18 16:30:00','tarde',false)) t(moment,turno,allowed) loop
   if business_internal.attendance_window(h,item.turno,item.moment) is distinct from item.allowed then raise exception 'schedule_mismatch_%_%',item.moment,item.turno;end if;matrix=matrix+1;
  end loop;
  if business_internal.attendance_window(h||'{"tardeDesde":"11:00"}', 'mañana','2026-10-15 09:00') then raise exception 'overlapping_schedule_accepted';end if;
  -- Cover almost the entire local day for a deterministic live write on business days.
  h='{"mananaDesde":"00:00","mananaHasta":"12:00","tardeDesde":"12:00","tardeHasta":"23:59","sabadoDesde":"00:00","sabadoHasta":"23:59","toleranciaMin":0}';local_now=clock_timestamp() at time zone 'America/Argentina/Buenos_Aires';
  select to_jsonb(c)||jsonb_build_object('horarios',h) into cfg from public.configuracion_empresa c where id='empresa';
  changes=jsonb_build_object('sucursales',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',branch,'nombre','Sucursal QA','activa',true)),'delete','[]'::jsonb),'empleados',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',employee,'nombre','Empleado QA','sucursal',branch,'activo',true)),'delete','[]'::jsonb),'configuracion_empresa',jsonb_build_object('upsert',jsonb_build_array(cfg),'delete','[]'::jsonb));select r.revision into revision from public.business_revision r where id;perform public.commit_business_changes(changes,revision,gen_random_uuid());
  shift=case when business_internal.attendance_window(h,'mañana',local_now) then 'mañana' when business_internal.attendance_window(h,'tarde',local_now) then 'tarde' else null end;
  other_shift=case when shift='mañana' then 'tarde' else 'mañana' end;
  row_data=jsonb_build_object('id',prefix||'-record','empleado_id',employee,'fecha',local_now::date,'turno',coalesce(shift,'mañana'),'ingreso',to_char(local_now,'HH24:MI'),'salida','','metadata','{}'::jsonb);
  begin
   changes=jsonb_build_object('asistencias',jsonb_build_object('upsert',jsonb_build_array(row_data||jsonb_build_object('turno',other_shift)),'delete','[]'::jsonb));select r.revision into revision from public.business_revision r where id;perform public.commit_business_changes(changes,revision,gen_random_uuid());raise exception 'opposite_shift_accepted';
  exception when invalid_parameter_value then rejected=rejected+1;end;
  begin
   changes=jsonb_build_object('asistencias',jsonb_build_object('upsert',jsonb_build_array(row_data||jsonb_build_object('fecha',local_now::date-1)),'delete','[]'::jsonb));select r.revision into revision from public.business_revision r where id;perform public.commit_business_changes(changes,revision,gen_random_uuid());raise exception 'backdated_present_accepted';
  exception when invalid_parameter_value then rejected=rejected+1;end;
  begin
   changes=jsonb_build_object('asistencias',jsonb_build_object('upsert',jsonb_build_array(row_data||jsonb_build_object('fecha',local_now::date+1)),'delete','[]'::jsonb));select r.revision into revision from public.business_revision r where id;perform public.commit_business_changes(changes,revision,gen_random_uuid());raise exception 'future_present_accepted';
  exception when invalid_parameter_value then rejected=rejected+1;end;
  if shift is not null then
   changes=jsonb_build_object('asistencias',jsonb_build_object('upsert',jsonb_build_array(row_data),'delete','[]'::jsonb));select r.revision into revision from public.business_revision r where id;perform public.commit_business_changes(changes,revision,gen_random_uuid());select metadata->'ingresoRegistradoEn' into stamp from public.asistencias where id=prefix||'-record';if stamp is null then raise exception 'server_timestamp_missing';end if;
   begin
    changes=jsonb_build_object('asistencias',jsonb_build_object('upsert',jsonb_build_array(row_data||jsonb_build_object('id',prefix||'-duplicate')),'delete','[]'::jsonb));select r.revision into revision from public.business_revision r where id;perform public.commit_business_changes(changes,revision,gen_random_uuid());raise exception 'duplicate_present_accepted';
   exception when unique_violation then rejected=rejected+1;end;
   begin
    changes=jsonb_build_object('asistencias',jsonb_build_object('upsert',jsonb_build_array(row_data||jsonb_build_object('turno',other_shift)),'delete','[]'::jsonb));select r.revision into revision from public.business_revision r where id;perform public.commit_business_changes(changes,revision,gen_random_uuid());raise exception 'existing_present_retargeted';
   exception when invalid_parameter_value then rejected=rejected+1;end;
   -- A later exit is an update of the original present, not a new present.
   update public.configuracion_empresa set horarios=h||'{"mananaDesde":"01:00","mananaHasta":"01:01","tardeDesde":"02:00","tardeHasta":"02:01","sabadoDesde":"03:00","sabadoHasta":"03:01"}' where id='empresa';
   changes=jsonb_build_object('asistencias',jsonb_build_object('upsert',jsonb_build_array(row_data||jsonb_build_object('salida',to_char(local_now+interval '1 minute','HH24:MI'))),'delete','[]'::jsonb));select r.revision into revision from public.business_revision r where id;perform public.commit_business_changes(changes,revision,gen_random_uuid());
   if (select ingreso from public.asistencias where id=prefix||'-record')<>row_data->>'ingreso' or (select metadata->'ingresoRegistradoEn' from public.asistencias where id=prefix||'-record')<>stamp then raise exception 'entry_was_changed_on_exit';end if;
  end if;
  result=jsonb_build_object('status','pass','scheduleCases',matrix,'invalidWritesRejected',rejected,'validEntryAndLateExit',shift is not null,'serverShift',shift,'originalEntryTimestampPreserved',shift is not null);
 end;
 perform set_config('request.jwt.claim.sub',owner_id::text,true);data=public.load_business_data();result=result||jsonb_build_object('revisionBefore',before_data->'revision','revisionInTest',data->'revision','rollback','explicit transaction rollback follows');perform set_config('qa.attendance_shift',result::text,false);
end;
$qa$;
select current_setting('qa.attendance_shift')::jsonb as test_result;

rollback;
