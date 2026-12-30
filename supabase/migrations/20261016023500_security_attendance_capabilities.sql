-- Split capabilities without granting any operation to ordinary/custom roles.
-- Canonical roles retain only capabilities they already had in the old application.
update public.roles set acciones=acciones||array['empleadosGestionar']
 where id in('admin_general','administrativo') and 'asistenciaRegistrar'=any(acciones) and not 'empleadosGestionar'=any(acciones);
update public.roles set acciones=acciones||array['adelantosGestionar']
 where id in('admin_general','administrativo') and 'asistenciaRegistrar'=any(acciones) and not 'adelantosGestionar'=any(acciones);
update public.roles set acciones=acciones||array['asistenciaCorregir']
 where id='admin_general' and 'sueldosGestionar'=any(acciones) and not 'asistenciaCorregir'=any(acciones);
update public.roles set acciones=acciones||array['transportePagar']
 where id='admin_general' and 'transporteGestionar'=any(acciones) and not 'transportePagar'=any(acciones);
update business_internal.models set definition=jsonb_set(definition,'{write}','["empleadosGestionar","sueldosGestionar"]') where table_name='empleados';
update business_internal.models set definition=jsonb_set(definition,'{write}','["adelantosGestionar","sueldosGestionar"]') where table_name='adelantos_sueldo';
update business_internal.models set definition=jsonb_set(definition,'{write}','["asistenciaRegistrar","asistenciaCorregir"]') where table_name='asistencias';
update business_internal.models set definition=jsonb_set(definition,'{write}','["transportePagar"]') where table_name='pagos_chofer';

create or replace function business_internal.enforce_attendance_shift() returns trigger
language plpgsql security definer set search_path='' as $$
declare prior public.asistencias;employee public.empleados;h jsonb;moment timestamp without time zone=clock_timestamp() at time zone 'America/Argentina/Buenos_Aires';op text=business_internal.current_operation();ctx jsonb;actor text;
begin
 select * into employee from public.empleados where id=new.empleado_id and activo;
 if employee.id is null or not public.business_branch_allowed(employee.sucursal) then raise exception 'Empleado fuera de tu alcance o inactivo.' using errcode='42501';end if;
 if tg_op='UPDATE' then prior=old;else select * into prior from public.asistencias where id=new.id;end if;
 if exists(select 1 from public.asistencias a where a.empleado_id=new.empleado_id and a.fecha=new.fecha and a.turno=new.turno and a.id<>new.id) then raise exception 'Ya existe un fichaje para este empleado y turno.' using errcode='23505';end if;
 select nombre into actor from public.perfiles where id=auth.uid();
 if op='attendance.correct' then
  if not public.business_can('asistenciaCorregir') then raise exception 'Sin permiso para corregir asistencia.' using errcode='42501';end if;
  ctx=nullif(current_setting('peuser.operation_context',true),'')::jsonb;
  if length(trim(coalesce(ctx->>'reason','')))<5 or length(ctx->>'reason')>1000 then raise exception 'La corrección exige un motivo de 5 a 1.000 caracteres.' using errcode='22023';end if;
  if prior.id is null then raise exception 'La corrección se aplica a un fichaje existente.' using errcode='22023';end if;
  if new.empleado_id is distinct from prior.empleado_id or new.fecha is distinct from prior.fecha or new.turno is distinct from prior.turno then raise exception 'La corrección no reasigna empleado, fecha ni turno.' using errcode='42501';end if;
  if new.ingreso<>'' and new.ingreso!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or new.salida<>'' and new.salida!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or (coalesce(new.ingreso,'')='' and coalesce(new.salida,'')<>'') then raise exception 'Horas de corrección inválidas.' using errcode='22023';end if;
  new.metadata=coalesce(prior.metadata,'{}')||jsonb_build_object('corregidoPor',actor,'corregidoPorId',auth.uid(),'corregidoEn',clock_timestamp(),'motivoCorreccion',trim(ctx->>'reason'));
  return new;
 end if;
 if op<>'attendance.clock' or not public.business_can('asistenciaRegistrar') then raise exception 'Usá el fichaje ordinario o una corrección administrativa.' using errcode='42501';end if;
 if new.fecha is distinct from moment::date then raise exception 'El fichaje ordinario solo registra el día actual del servidor.' using errcode='22023';end if;
 if prior.id is not null and (new.empleado_id is distinct from prior.empleado_id or new.turno is distinct from prior.turno or new.fecha is distinct from prior.fecha) then raise exception 'El fichaje no puede reasignarse.' using errcode='42501';end if;
 select horarios into h from public.configuracion_empresa where id='empresa';
 if coalesce(prior.ingreso,'')='' then
  if coalesce(new.ingreso,'')='' or coalesce(new.salida,'')<>'' or not business_internal.attendance_window(h,new.turno,moment) then raise exception 'El ingreso no corresponde al turno actual.' using errcode='22023';end if;
  if new.ingreso!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or abs(extract(epoch from (moment::time-new.ingreso::time)))>120 then raise exception 'El ingreso debe marcarse con la hora actual; para otra hora usá corrección justificada.' using errcode='22023';end if;
  new.ingreso=to_char(moment,'HH24:MI');new.fecha=moment::date;
  new.metadata=coalesce(prior.metadata,'{}')||jsonb_build_object('ingresoRegistradoEn',clock_timestamp(),'registradoPor',actor,'registradoPorId',auth.uid());
 else
  if new.ingreso is distinct from prior.ingreso then raise exception 'El ingreso registrado no se edita desde el fichaje ordinario.' using errcode='42501';end if;
  if coalesce(prior.salida,'')<>'' then
   if new.salida is distinct from prior.salida then raise exception 'La salida registrada solo admite corrección justificada.' using errcode='42501';end if;
   new.metadata=prior.metadata;return new;
  end if;
  if coalesce(new.salida,'')='' then new.metadata=prior.metadata;return new;end if;
  if new.salida!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or abs(extract(epoch from(moment::time-new.salida::time)))>120 then raise exception 'La salida debe marcarse con la hora actual del servidor.' using errcode='22023';end if;
  new.salida=to_char(moment,'HH24:MI');
  new.metadata=coalesce(prior.metadata,'{}')||jsonb_build_object('salidaRegistradaEn',clock_timestamp(),'salidaRegistradaPor',actor,'salidaRegistradaPorId',auth.uid());
 end if;
 return new;
end $$;

create or replace function business_internal.validate_attendance_operation(operation text,operation_context jsonb) returns void
language plpgsql stable security definer set search_path='' as $$
declare r record;value numeric;days numeric;advance numeric;employee public.empleados;week_start date;week_end date;
begin
 if operation='attendance.correct' and length(trim(coalesce(operation_context->>'reason','')))<5 then raise exception 'Explicá la corrección.' using errcode='22023';end if;
 for r in select * from business_internal.changed_records('adelantos_sueldo') loop
  if r.before_value is not null and ((business_internal.record_value(r.before_value)-'metadata') is distinct from (business_internal.record_value(r.after_value)-'metadata') or (coalesce(r.before_value->'metadata','{}')-'descontadoEn') is distinct from (coalesce(r.after_value->'metadata','{}')-'descontadoEn')) then raise exception 'El adelanto original no se reescribe.' using errcode='42501';end if;
  if r.before_value is not null and operation<>'payroll.pay' and business_internal.record_value(r.after_value) is distinct from business_internal.record_value(r.before_value) then raise exception 'Descontar un adelanto exige liquidarlo junto al sueldo.' using errcode='42501';end if;
 end loop;
 for r in select * from business_internal.changed_records('liquidaciones_sueldo') where before_value is null loop
  week_start=(r.after_value->>'semana_desde')::date;week_end=(r.after_value->>'semana_hasta')::date;
  if week_start is null or week_end is null or week_end<week_start or week_end-week_start>6 then raise exception 'Período de liquidación inválido.' using errcode='22023';end if;
  if exists(select 1 from public.liquidaciones_sueldo p where p.id<>r.record_id and p.empleado_id=r.after_value->>'empleado_id' and daterange(p.semana_desde,p.semana_hasta,'[]')&&daterange(week_start,week_end,'[]')) then raise exception 'El empleado ya tiene una liquidación para ese período.' using errcode='23505';end if;
  select * into employee from public.empleados where id=r.after_value->>'empleado_id';
  select count(*)*0.5 into days from public.asistencias a where a.empleado_id=employee.id and a.fecha between week_start and week_end and extract(isodow from a.fecha)<=6 and coalesce(a.ingreso,'')<>'';
  select (p->>'valorDia')::numeric into value from public.configuracion_empresa c cross join lateral jsonb_array_elements(c.puestos) p where c.id='empresa' and p->>'nombre'=employee.puesto limit 1;
  select coalesce(sum(a.monto),0) into advance from public.adelantos_sueldo a where a.empleado_id=employee.id and a.fecha between week_start and week_end and (a.metadata->>'descontadoEn' is null or a.metadata->>'descontadoEn'=r.record_id);
  if (r.after_value->>'bruto')::numeric is distinct from round(days*coalesce(value,0)) or (r.after_value->>'jornadas')::numeric is distinct from days or (r.after_value->>'neto')::numeric is distinct from round(days*coalesce(value,0)-advance,2) then raise exception 'El sueldo debe coincidir con las jornadas y adelantos registrados.' using errcode='42501';end if;
 end loop;
end $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
