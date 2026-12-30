-- 18/12/2026 · Asistencia por hora y presente solo desde la red del corralón (20261218130000_asistencia_por_hora_y_red.sql).
-- Corre SOLO contra una base descartable (scripts/test-security-sql.mjs); todo se revierte al final.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
do $t$
declare ws date=date_trunc('week',current_date)::date-14; liq jsonb; r jsonb;
begin
 perform pg_temp.logout();
 update public.configuracion_empresa set horarios='{"mananaDesde":"08:00","mananaHasta":"12:30","tardeDesde":"16:00","tardeHasta":"20:00","sabadoDesde":"08:00","sabadoHasta":"12:00","toleranciaMin":0}'::jsonb,
  puestos='[{"nombre":"Operario","valorHora":1000},{"nombre":"Viejo","valorDia":8500}]'::jsonb where id='empresa';
 insert into public.empleados(id,nombre,puesto,sucursal,activo) values('qa-h2','Empleado viejo QA','Viejo','qa',true);
 -- Lunes: 08:00–12:30 y 16:00–20:00 (8 h 30). Martes: 08:10–12:00 (3 h 50). Miércoles: entrada sin salida (no suma).
 -- Sábado: 08:00–10:00, pero el sábado con presente vale un día de semana completo (8 h 30). Total 20 h 50 = 1250 min.
 -- Carga de datos históricos (como una planilla vieja): sin el control del fichaje ordinario.
 perform set_config('session_replication_role','replica',true);
 insert into public.asistencias(id,empleado_id,fecha,turno,ingreso,salida) values
  ('qa-h-1m','qa',ws,'mañana','08:00','12:30'),('qa-h-1t','qa',ws,'tarde','16:00','20:00'),
  ('qa-h-2m','qa',ws+1,'mañana','08:10','12:00'),('qa-h-3m','qa',ws+2,'mañana','08:00',''),
  ('qa-h-6m','qa',ws+5,'mañana','08:00','10:00'),
  ('qa-h2-1m','qa-h2',ws,'mañana','08:00','12:30');
 -- Adelanto de toda la semana: el neto queda en 0 (un neto mayor exige su egreso de caja, que se prueba aparte).
 insert into public.adelantos_sueldo(id,empleado_id,fecha,monto,observacion,usuario,metadata) values('qa-h-adv','qa',ws+1,20833,'QA','QA','{}');
 perform set_config('session_replication_role','origin',true);

 -- 1) Cálculo del servidor.
 if business_internal.attendance_full_day_minutes()<>510 then raise exception '[día completo] %',business_internal.attendance_full_day_minutes();end if;
 if business_internal.attendance_week_minutes('qa',ws,ws+5)<>1250 then raise exception '[minutos semana] %',business_internal.attendance_week_minutes('qa',ws,ws+5);end if;
 if business_internal.hourly_rate('Operario')<>1000 then raise exception '[valor hora]';end if;
 -- Un puesto sin valor por hora usa su jornada ÷ horas del día: 8.500 ÷ 8,5 = 1.000.
 if business_internal.hourly_rate('Viejo')<>1000 then raise exception '[valor hora desde jornada] %',business_internal.hourly_rate('Viejo');end if;

 -- 2) La liquidación tiene que coincidir con las horas: 1250 min × $1.000/h = $20.833.
 liq=jsonb_build_object('id','qa-h-liq','empleado_id','qa','fecha',current_date,'semana_desde',ws,'semana_hasta',ws+5,'bruto',20833,'adelantos',20833,'neto',0,'usuario','QA','metadata',jsonb_build_object('horas',20.83,'valorHora',1000));
 perform pg_temp.expect_denied(1,'payroll.pay',jsonb_build_object('liquidaciones_sueldo',jsonb_build_object('upsert',jsonb_build_array(liq||'{"bruto":25000}'::jsonb),'delete','[]'::jsonb)),'{}','42501','%horas trabajadas%','bruto inflado');
 perform pg_temp.expect_denied(1,'payroll.pay',jsonb_build_object('liquidaciones_sueldo',jsonb_build_object('upsert',jsonb_build_array(liq||'{"metadata":{"horas":30,"valorHora":1000}}'::jsonb),'delete','[]'::jsonb)),'{}','42501','%horas trabajadas%','horas falsas');
 perform pg_temp.expect_ok(1,'payroll.pay',jsonb_build_object('liquidaciones_sueldo',jsonb_build_object('upsert',jsonb_build_array(liq),'delete','[]'::jsonb)),'{}','liquidación por hora');

 -- 3) Red del corralón: sin red registrada no se exige; registrada, solo desde esa conexión (IPv6 por prefijo /64).
 perform set_config('request.headers','{"x-forwarded-for":"200.10.20.30, 10.0.0.1"}',true);
 if business_internal.client_ip()<>'200.10.20.30' then raise exception '[ip] %',business_internal.client_ip();end if;
 perform set_config('request.headers','{"cf-connecting-ip":"181.1.2.3","x-forwarded-for":"1.1.1.1"}',true);
 if business_internal.client_ip()<>'181.1.2.3' then raise exception '[ip cloudflare] %',business_internal.client_ip();end if;
 perform business_internal.require_branch_network('qa');
 perform pg_temp.logout();
 update public.sucursales set metadata=coalesce(metadata,'{}')||'{"redesAsistencia":[{"ip":"181.1.2.3"},{"ip":"2800:810:4a2:1::5"}]}'::jsonb where id='qa';
 perform business_internal.require_branch_network('qa');
 perform set_config('request.headers','{"cf-connecting-ip":"2800:810:4a2:1:abcd::9"}',true);
 perform business_internal.require_branch_network('qa');
 perform set_config('request.headers','{"cf-connecting-ip":"190.5.5.5"}',true);
 begin perform business_internal.require_branch_network('qa'); raise exception '[red] se aceptó otra conexión';
 exception when sqlstate '42501' then if sqlerrm not like '%WiFi del corralón%' then raise;end if;end;
 -- Otra sucursal sin red registrada no se ve afectada.
 perform business_internal.require_branch_network('other');

 -- 4) El presente ordinario desde otra conexión se rechaza; la corrección justificada no depende de la red.
 perform pg_temp.expect_denied(2,'attendance.clock',jsonb_build_object('asistencias',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','qa-h-hoy','empleado_id','qa','fecha',(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date,'turno','mañana','ingreso',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','HH24:MI'),'salida','')),'delete','[]'::jsonb)),'{}','42501','%WiFi del corralón%','presente desde otra red');
 perform pg_temp.expect_ok(1,'attendance.correct',jsonb_build_object('asistencias',jsonb_build_object('upsert',jsonb_build_array((select to_jsonb(a) from public.asistencias a where id='qa-h-3m')||'{"salida":"12:00"}'::jsonb),'delete','[]'::jsonb)),'{"reason":"Se olvidó de marcar la salida"}','corrección fuera de la red');
 -- Desde la red del corralón, el rechazo ya no es por la red (puede serlo por el horario del turno).
 perform set_config('request.headers','{"cf-connecting-ip":"181.1.2.3"}',true);
 perform pg_temp.login(2);
 begin
  perform public.commit_business_operation('attendance.clock',jsonb_build_object('asistencias',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','qa-h-hoy','empleado_id','qa','fecha',(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date,'turno','mañana','ingreso',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','HH24:MI'),'salida','')),'delete','[]'::jsonb)),pg_temp.rev(),gen_random_uuid(),'{}');
 exception when others then if sqlerrm like '%WiFi%' then raise exception '[red] rechazó la red registrada: %',sqlerrm;end if;end;

 -- 5) La dirección de la conexión la consulta solo un usuario activo.
 perform pg_temp.logout();
 begin perform public.business_client_ip(); raise exception '[ip] sin sesión';exception when sqlstate '42501' then null;end;
 perform pg_temp.login(2);
 if public.business_client_ip()<>'181.1.2.3' then raise exception '[ip rpc]';end if;
end $t$;
rollback;
select 'asistencia-por-hora: OK' as resultado;
