-- 18/12/2026 · Control de turnos: sueldo por hora trabajada y presente solo desde la red del corralón.
-- Decisiones de Pablo (18/12):
--  * Se paga por hora trabajada (entrada → salida de cada turno), con un valor por hora en cada puesto.
--    Si un puesto todavía no tiene valor por hora, se usa su valor por jornada ÷ horas de un día de semana.
--  * El sábado, si el empleado vino (aunque sea solo a la mañana), se paga como día completo: las horas de un día
--    de semana según el horario de Configuración (mañana + tarde).
--  * El presente lo marcan los encargados con el permiso "Registrar asistencia" desde su usuario (sin cambios).
--  * El presente (entrada y salida ordinarias) solo se acepta desde la conexión a internet registrada de la sucursal
--    del empleado. Las correcciones justificadas no dependen de la red. Si la sucursal no tiene red registrada, no se exige.
-- ESTADO: verificada en una base local descartable (supabase/tests/asistencia-por-hora.sql). NO aplicada a producción.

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

-- 1) Dirección de internet de quien llama (la fija el borde de Supabase; el cliente no la elige).
create or replace function business_internal.client_ip() returns text
language plpgsql stable security definer set search_path='' as $$
declare h jsonb;ip text;
begin
 begin h=nullif(current_setting('request.headers',true),'')::jsonb;exception when others then h=null;end;
 ip=btrim(coalesce(h->>'cf-connecting-ip',split_part(coalesce(h->>'x-forwarded-for',''),',',1),h->>'x-real-ip',''));
 if ip='' then return null;end if;
 begin perform ip::inet;exception when others then return null;end;
 return ip;
end $$;
-- Misma red: IPv4 exacta; IPv6 por su prefijo /64 (cada equipo de la misma conexión tiene su propia dirección IPv6).
create or replace function business_internal.same_network(a text,b text) returns boolean
language plpgsql immutable set search_path='' as $$
begin
 if a is null or b is null then return false;end if;
 if family(a::inet)<>family(b::inet) then return false;end if;
 if family(a::inet)=6 then return network(set_masklen(a::inet,64))=network(set_masklen(b::inet,64));end if;
 return host(a::inet)=host(b::inet);
exception when others then return false;
end $$;
create or replace function business_internal.require_branch_network(branch text) returns void
language plpgsql stable security definer set search_path='' as $$
declare allowed jsonb;ip text=business_internal.client_ip();
begin
 select coalesce(jsonb_agg(x.v),'[]'::jsonb) into allowed from public.sucursales s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.metadata->'redesAsistencia')='array' then s.metadata->'redesAsistencia' else '[]'::jsonb end) x(v)
  where branch is null or s.id=branch;
 if jsonb_array_length(allowed)=0 then return;end if;
 if not exists(select 1 from jsonb_array_elements(allowed) x(v) where business_internal.same_network(x.v->>'ip',ip)) then
  raise exception 'El presente solo se marca desde el WiFi del corralón. Conectate a la red de la sucursal (no con datos móviles) y volvé a intentar.' using errcode='42501';
 end if;
end $$;
-- Para registrar la red desde Configuración: devuelve la dirección de esta conexión.
create or replace function public.business_client_ip() returns text
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.perfiles where id=auth.uid() and activo) then raise exception 'Sesión inválida.' using errcode='42501';end if;
 return business_internal.client_ip();
end $$;
revoke all on function public.business_client_ip() from public,anon;
grant execute on function public.business_client_ip() to authenticated;

select pg_temp.patch_function('business_internal.enforce_attendance_shift()',array[
 $a$ if new.fecha is distinct from moment::date then raise exception 'El fichaje ordinario solo registra el día actual del servidor.'$a$,
 $b$ perform business_internal.require_branch_network(employee.sucursal);
 if new.fecha is distinct from moment::date then raise exception 'El fichaje ordinario solo registra el día actual del servidor.'$b$]);

-- 2) Sueldo por hora trabajada; el sábado con presente vale un día de semana completo.
create or replace function business_internal.attendance_full_day_minutes() returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce((select extract(epoch from ((h->>'mananaHasta')::time-(h->>'mananaDesde')::time))/60+extract(epoch from ((h->>'tardeHasta')::time-(h->>'tardeDesde')::time))/60
  from (select horarios h from public.configuracion_empresa where id='empresa') c),0)
$$;
create or replace function business_internal.attendance_week_minutes(employee_id text,week_start date,week_end date) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce((select sum(case when d<0 then d+1440 else d end) from (
   select extract(epoch from (a.salida::time-a.ingreso::time))/60 d from public.asistencias a
   where a.empleado_id=employee_id and a.fecha between week_start and week_end and extract(isodow from a.fecha)<=5 and coalesce(a.ingreso,'')<>'' and coalesce(a.salida,'')<>'') x),0)
 +(select count(distinct a.fecha) from public.asistencias a where a.empleado_id=employee_id and a.fecha between week_start and week_end and extract(isodow from a.fecha)=6 and coalesce(a.ingreso,'')<>'')*business_internal.attendance_full_day_minutes()
$$;
create or replace function business_internal.hourly_rate(position_name text) returns numeric
language sql stable security definer set search_path='' as $$
 select coalesce((select coalesce(nullif(p->>'valorHora','')::numeric,case when business_internal.attendance_full_day_minutes()>0 then round(coalesce(nullif(p->>'valorDia','')::numeric,0)*60/business_internal.attendance_full_day_minutes()) else 0 end)
  from public.configuracion_empresa c cross join lateral jsonb_array_elements(c.puestos) p where c.id='empresa' and p->>'nombre'=position_name limit 1),0)
$$;

select pg_temp.patch_function('business_internal.validate_attendance_operation(text,jsonb)',array[
 $a$  select count(*)*0.5 into days from public.asistencias a where a.empleado_id=employee.id and a.fecha between week_start and week_end and extract(isodow from a.fecha)<=6 and coalesce(a.ingreso,'')<>'';$a$,
 $b$  -- days = minutos a pagar de la semana (por hora; sábado con presente = día completo).
  days=business_internal.attendance_week_minutes(employee.id,week_start,week_end);$b$,
 $a$  select (p->>'valorDia')::numeric into value from public.configuracion_empresa c cross join lateral jsonb_array_elements(c.puestos) p where c.id='empresa' and p->>'nombre'=employee.puesto limit 1;$a$,
 $b$  value=business_internal.hourly_rate(employee.puesto);$b$,
 $a$  if (r.after_value->>'bruto')::numeric is distinct from round(days*coalesce(value,0)) or (r.after_value->>'jornadas')::numeric is distinct from days or (r.after_value->>'neto')::numeric is distinct from round(days*coalesce(value,0)-advance,2) then raise exception 'El sueldo debe coincidir con las jornadas y adelantos registrados.' using errcode='42501';end if;$a$,
 $b$  if (r.after_value->>'bruto')::numeric is distinct from round(days*value/60) or coalesce((r.after_value->'metadata'->>'horas')::numeric,round(days/60,2)) is distinct from round(days/60,2) or coalesce((r.after_value->'metadata'->>'valorHora')::numeric,value) is distinct from value or (r.after_value->>'neto')::numeric is distinct from round(round(days*value/60)-advance,2) then raise exception 'El sueldo debe coincidir con las horas trabajadas y los adelantos registrados.' using errcode='42501';end if;$b$]);

revoke all on all functions in schema business_internal from public,anon,authenticated;
