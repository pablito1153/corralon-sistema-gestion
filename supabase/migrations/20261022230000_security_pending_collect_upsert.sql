-- Cobrar un pago pendiente fallaba con "Los importes y artículos de una venta cobrada son históricos".
-- El cliente guarda con INSERT ... ON CONFLICT DO UPDATE y Postgres corre antes el trigger BEFORE INSERT:
-- operation_guard ya resuelve la fila existente, pero el guard recibía verb='INSERT' y exigía 'UPDATE'.
-- Si hay fila previa, el INSERT es en realidad una actualización: se evalúa con las mismas reglas.
do $$
declare d text=pg_get_functiondef('business_internal.guard_critical_record(text,text,jsonb,jsonb)'::regprocedure);
 anchor text=$a$ if model_table in('cajas','cierres_caja') then new_row=$a$;
 fix text=$b$ if verb='INSERT' and old_row is not null then verb='UPDATE';end if;
$b$;
begin
 if position(fix in d)>0 then return;end if;
 if position(anchor in d)=0 then raise exception 'Patrón no encontrado en guard_critical_record';end if;
 execute replace(d,anchor,fix||anchor);
end $$;
