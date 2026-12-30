-- 23/12/2026 · Horas extra con recargo configurable (anotación de la reunión del 22/12).
--  * De lunes a viernes, lo que pasa de la semana completa (5 días) son horas de más.
--  * El sábado con presente se sigue pagando como día completo, se cubra o no. Las horas que le faltan (día completo − horario del
--    sábado) se cubren primero con las horas de más de la semana y después con las del propio sábado.
--  * Lo que sobra es hora extra: hora común más el recargo de Configuración (horarios.recargoExtraPct y recargoExtraSabadoPct;
--    sin guardar, 50%).
-- La misma cuenta está en packages/shared/src/overtime.ts. Los sueldos ya pagados no cambian.
-- ESTADO: verificada en una base local descartable (supabase/tests/horas-extra.sql). Aplicada a producción el 23/12/2026.

create or replace function pg_temp.patch_function(signature text,replacements text[]) returns void language plpgsql as $$
declare d text=pg_get_functiondef(signature::regprocedure);i int;
begin
 for i in 1..array_length(replacements,1) by 2 loop
  if position(replacements[i] in d)=0 then raise exception 'Patrón no encontrado en %: %',signature,replacements[i];end if;
  if (length(d)-length(replace(d,replacements[i],'')))<>length(replacements[i]) then raise exception 'Patrón ambiguo (aparece más de una vez) en %: %',signature,replacements[i];end if;
  d=replace(d,replacements[i],replacements[i+1]);
 end loop;
 execute d;
end $$;

create or replace function business_internal.overtime_pct(setting text) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce((select case when horarios->>setting ~ '^[0-9]{1,3}$' and (horarios->>setting)::int<=300 then (horarios->>setting)::numeric end from public.configuracion_empresa where id='empresa'),50)
$$;
create or replace function business_internal.attendance_week_pay(employee_id text,week_start date,week_end date,out comunes numeric,out extra_semana numeric,out extra_sabado numeric)
language plpgsql stable security definer set search_path='' as $$
declare dia numeric=business_internal.attendance_full_day_minutes();horario numeric;semana numeric;sabado numeric;vino boolean;faltan numeric;cubre numeric;
begin
 select coalesce(extract(epoch from ((horarios->>'sabadoHasta')::time-(horarios->>'sabadoDesde')::time))/60,0) into horario from public.configuracion_empresa where id='empresa';
 select coalesce(sum(x.d) filter(where not x.sab),0),coalesce(sum(x.d) filter(where x.sab),0),coalesce(bool_or(x.sab),false) into semana,sabado,vino from (
  select extract(isodow from a.fecha)=6 sab,case when coalesce(a.salida,'')='' then 0
    else mod(extract(epoch from (a.salida::time-a.ingreso::time))::numeric/60+1440,1440) end d
   from public.asistencias a where a.empleado_id=employee_id and a.fecha between week_start and week_end and extract(isodow from a.fecha)<=6 and coalesce(a.ingreso,'')<>'') x;
 extra_semana=greatest(0,semana-dia*5);
 extra_sabado=case when vino then greatest(0,sabado-coalesce(horario,0)) else 0 end;
 faltan=case when vino then greatest(0,dia-coalesce(horario,0)) else 0 end;
 comunes=least(semana,dia*5)+case when vino then dia else 0 end;
 cubre=least(faltan,extra_semana);extra_semana=extra_semana-cubre;
 extra_sabado=extra_sabado-least(faltan-cubre,extra_sabado);
end $$;
-- Minutos a pagar (comunes + extra) y sueldo bruto de la semana.
create or replace function business_internal.attendance_week_minutes(employee_id text,week_start date,week_end date) returns numeric
language sql stable security definer set search_path='' as $$
 select comunes+extra_semana+extra_sabado from business_internal.attendance_week_pay(employee_id,week_start,week_end)
$$;
create or replace function business_internal.attendance_week_gross(employee_id text,week_start date,week_end date,rate numeric) returns numeric
language sql stable security definer set search_path='' as $$
 select round((comunes*100+extra_semana*(100+business_internal.overtime_pct('recargoExtraPct'))+extra_sabado*(100+business_internal.overtime_pct('recargoExtraSabadoPct')))*rate/6000)
 from business_internal.attendance_week_pay(employee_id,week_start,week_end)
$$;

select pg_temp.patch_function('business_internal.validate_attendance_operation(text,jsonb)',array[
 $a$(r.after_value->>'bruto')::numeric is distinct from round(days*value/60) or$a$,
 $b$(r.after_value->>'bruto')::numeric is distinct from business_internal.attendance_week_gross(employee.id,week_start,week_end,value) or$b$,
 $a$is distinct from round(round(days*value/60)-advance,2)$a$,
 $b$is distinct from round(business_internal.attendance_week_gross(employee.id,week_start,week_end,value)-advance,2)$b$]);

revoke all on all functions in schema business_internal from public,anon,authenticated;
