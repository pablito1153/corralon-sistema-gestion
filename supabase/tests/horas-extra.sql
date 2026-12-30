-- 23/12/2026 · Horas extra (20261223183157_horas_extra.sql). Corre SOLO contra una base descartable; todo se revierte al final.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
do $t$
declare ws date=date_trunc('week',current_date)::date-14; liq jsonb; x record; d int;
begin
 perform pg_temp.logout();
 update public.configuracion_empresa set horarios='{"mananaDesde":"08:00","mananaHasta":"12:00","tardeDesde":"14:00","tardeHasta":"18:00","sabadoDesde":"08:00","sabadoHasta":"12:00","toleranciaMin":0}'::jsonb,
  puestos='[{"nombre":"Operario","valorHora":1000}]'::jsonb where id='empresa';
 insert into public.empleados(id,nombre,puesto,sucursal,activo) values('he-b','Sin extras QA','Operario','qa',true),('he-c','Sábado largo QA','Operario','qa',true),('he-d','No vino el sábado QA','Operario','qa',true);
 perform set_config('session_replication_role','replica',true);
 -- qa: 46 h de lunes a viernes (tres días hasta las 20:00) y sábado de 4 h. 48 comunes + 2 extra.
 for d in 0..4 loop
  insert into public.asistencias(id,empleado_id,fecha,turno,ingreso,salida) values
   ('he-am'||d,'qa',ws+d,'mañana','08:00','12:00'),('he-at'||d,'qa',ws+d,'tarde','14:00',case when d<3 then '20:00' else '18:00' end),
   ('he-bm'||d,'he-b',ws+d,'mañana','08:00','12:00'),('he-bt'||d,'he-b',ws+d,'tarde','14:00','18:00'),
   ('he-cm'||d,'he-c',ws+d,'mañana','08:00','12:00'),('he-ct'||d,'he-c',ws+d,'tarde','14:00',case when d=0 then '21:00' else '18:00' end),
   ('he-dm'||d,'he-d',ws+d,'mañana','08:00','12:00'),('he-dt'||d,'he-d',ws+d,'tarde','14:00',case when d=0 then '20:00' else '18:00' end);
 end loop;
 insert into public.asistencias(id,empleado_id,fecha,turno,ingreso,salida) values('he-a6','qa',ws+5,'mañana','08:00','12:00'),('he-b6','he-b',ws+5,'mañana','08:00','12:00'),('he-c6','he-c',ws+5,'mañana','08:00','15:00');
 insert into public.adelantos_sueldo(id,empleado_id,fecha,monto,observacion,usuario,metadata) values('he-adv','qa',ws+1,51000,'QA','QA','{}');
 perform set_config('session_replication_role','origin',true);

 select * into x from business_internal.attendance_week_pay('qa',ws,ws+5);
 if (x.comunes,x.extra_semana,x.extra_sabado) is distinct from (2880::numeric,120::numeric,0::numeric) then raise exception '[extras] %',x;end if;
 if business_internal.attendance_week_gross('qa',ws,ws+5,1000)<>51000 then raise exception '[bruto 50 por defecto] %',business_internal.attendance_week_gross('qa',ws,ws+5,1000);end if;
 -- Sin horas de más, el sábado se paga completo igual.
 select * into x from business_internal.attendance_week_pay('he-b',ws,ws+5);
 if (x.comunes,x.extra_semana,x.extra_sabado) is distinct from (2880::numeric,0::numeric,0::numeric) then raise exception '[sábado completo] %',x;end if;
 -- 3 h de más en la semana + 3 h de más el sábado: 4 cubren y sobran 2 del sábado, con su propio recargo.
 select * into x from business_internal.attendance_week_pay('he-c',ws,ws+5);
 if (x.comunes,x.extra_semana,x.extra_sabado) is distinct from (2880::numeric,0::numeric,120::numeric) then raise exception '[extra del sábado] %',x;end if;
 -- Si no vino el sábado no hay nada que cubrir: todo lo de más es extra.
 select * into x from business_internal.attendance_week_pay('he-d',ws,ws+5);
 if (x.comunes,x.extra_semana,x.extra_sabado) is distinct from (2400::numeric,120::numeric,0::numeric) then raise exception '[sin sábado] %',x;end if;
 update public.configuracion_empresa set horarios=horarios||'{"recargoExtraPct":0,"recargoExtraSabadoPct":100}'::jsonb where id='empresa';
 if business_internal.attendance_week_gross('qa',ws,ws+5,1000)<>50000 or business_internal.attendance_week_gross('he-c',ws,ws+5,1000)<>52000 then raise exception '[recargos configurados]';end if;
 update public.configuracion_empresa set horarios=horarios||'{"recargoExtraPct":50}'::jsonb where id='empresa';

 -- El servidor exige el bruto con las extra: no acepta el cálculo anterior (54 h comunes) ni uno sin recargo.
 liq=jsonb_build_object('id','he-liq','empleado_id','qa','fecha',current_date,'semana_desde',ws,'semana_hasta',ws+5,'bruto',51000,'adelantos',51000,'neto',0,'usuario','QA','metadata',jsonb_build_object('horas',50,'valorHora',1000));
 perform pg_temp.expect_denied(1,'payroll.pay',jsonb_build_object('liquidaciones_sueldo',jsonb_build_object('upsert',jsonb_build_array(liq||'{"bruto":54000}'::jsonb),'delete','[]'::jsonb)),'{}','42501','%horas trabajadas%','cálculo anterior');
 perform pg_temp.expect_denied(1,'payroll.pay',jsonb_build_object('liquidaciones_sueldo',jsonb_build_object('upsert',jsonb_build_array(liq||'{"bruto":50000}'::jsonb),'delete','[]'::jsonb)),'{}','42501','%horas trabajadas%','sin recargo');
 perform pg_temp.expect_ok(1,'payroll.pay',jsonb_build_object('liquidaciones_sueldo',jsonb_build_object('upsert',jsonb_build_array(liq),'delete','[]'::jsonb)),'{}','sueldo con horas extra');
end $t$;
rollback;
select 'horas-extra: OK' as resultado;
