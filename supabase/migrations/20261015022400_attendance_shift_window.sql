-- Only a present for the currently scheduled shift may be registered.
-- The private clock parameter is for deterministic database tests; callers cannot execute it.
create function business_internal.attendance_window(h jsonb,shift text,local_now timestamp without time zone) returns boolean language plpgsql immutable set search_path='' as $$
declare key text; dow integer; start_time time; end_time time;
begin
 if shift is null or shift not in('mañana','tarde') or local_now is null then return false;end if;
 foreach key in array array['mananaDesde','mananaHasta','tardeDesde','tardeHasta','sabadoDesde','sabadoHasta'] loop
  if coalesce(h->>key,'') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then return false;end if;
 end loop;
 if (h->>'mananaDesde')::time>=(h->>'mananaHasta')::time or (h->>'tardeDesde')::time>=(h->>'tardeHasta')::time or (h->>'sabadoDesde')::time>=(h->>'sabadoHasta')::time or (h->>'mananaHasta')::time>(h->>'tardeDesde')::time then return false;end if;
 dow=extract(isodow from local_now);
 if dow=7 or (dow=6 and shift='tarde') then return false;end if;
 start_time=case when shift='tarde' then (h->>'tardeDesde')::time when dow=6 then (h->>'sabadoDesde')::time else (h->>'mananaDesde')::time end;
 end_time=case when shift='tarde' then (h->>'tardeHasta')::time when dow=6 then (h->>'sabadoHasta')::time else (h->>'mananaHasta')::time end;
 return local_now::time>=start_time and local_now::time<end_time;
end; $$;
create function business_internal.enforce_attendance_shift() returns trigger language plpgsql security definer set search_path='' as $$
declare previous public.asistencias; h jsonb; local_now timestamp without time zone; entry_time time;
begin
 if tg_op='UPDATE' then previous=old;else select * into previous from public.asistencias where id=new.id;end if;
 if coalesce(previous.ingreso,'')<>'' then
  if new.empleado_id is distinct from previous.empleado_id or new.fecha is distinct from previous.fecha or new.turno is distinct from previous.turno or new.ingreso is distinct from previous.ingreso then raise exception 'El presente ya está registrado; no se puede cambiar su fecha, turno, empleado ni ingreso.' using errcode='22023';end if;
  if previous.metadata?'ingresoRegistradoEn' then new.metadata=jsonb_set(new.metadata,'{ingresoRegistradoEn}',previous.metadata->'ingresoRegistradoEn');end if;
  return new;
 end if;
 if coalesce(new.ingreso,'')='' then
  if coalesce(new.salida,'')<>'' then raise exception 'Primero registrá el presente.' using errcode='22023';end if;
  return new;
 end if;
 local_now=clock_timestamp() at time zone 'America/Argentina/Buenos_Aires';
 select horarios into h from public.configuracion_empresa where id='empresa';
 if new.fecha is distinct from local_now::date or not business_internal.attendance_window(h,new.turno,local_now) then raise exception 'No se puede registrar el presente: la fecha o el turno no corresponde al horario actual de Argentina. Revisá los horarios en Configuración.' using errcode='22023';end if;
 -- The submitted hour must also belong to the same shift, rather than another shift.
 if new.ingreso !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Hora de ingreso inválida.' using errcode='22023';end if;
 entry_time=new.ingreso::time;
 if not business_internal.attendance_window(h,new.turno,new.fecha+entry_time) then raise exception 'La hora de ingreso no corresponde al turno.' using errcode='22023';end if;
 new.metadata=new.metadata||jsonb_build_object('ingresoRegistradoEn',clock_timestamp());
 return new;
end; $$;
create unique index asistencias_employee_date_shift_unique on public.asistencias(empleado_id,fecha,turno);
create trigger enforce_attendance_shift before insert or update on public.asistencias for each row execute function business_internal.enforce_attendance_shift();
revoke all on function business_internal.attendance_window(jsonb,text,timestamp without time zone) from public,anon,authenticated;
revoke all on function business_internal.enforce_attendance_shift() from public,anon,authenticated;
