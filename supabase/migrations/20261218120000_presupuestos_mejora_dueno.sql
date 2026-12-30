-- 18/12/2026 · Presupuestos a mejorar: desde el punto de venta se le pide al Dueño que mejore un presupuesto vigente
-- (con una observación); el Dueño ve costo y ganancia, baja el precio de los artículos y/o pone un descuento general,
-- y el presupuesto vuelve al punto de venta con 24 horas nuevas para pasarlo a caja. También puede responder que no
-- se puede mejorar (el presupuesto queda como estaba).
-- Decisiones de Pablo (18/12): precio por artículo y descuento general; SOLO el Dueño; 24 h nuevas al mejorar;
-- respuesta "no se puede mejorar" con comentario.
-- ESTADO: verificada en una base local descartable (supabase/tests/presupuestos-mejora.sql). NO aplicada a producción.
--
-- Diseño:
--  * Operación nueva quote.improve: solo el Dueño (no depende de permisos editables). Toca solo presupuestos y sus líneas.
--  * Responde un pedido pendiente (metadata.mejora.estado = 'pedida') de un presupuesto vigente.
--  * Las líneas solo cambian su precio (no se agregan ni quitan artículos ni cambian cantidades); el costo lo conserva
--    el servidor y la línea guarda su precio de lista anterior.
--  * Mejorado: el servidor renueva la vigencia (24 h desde ahora) y recalcula el descuento; el total no puede quedar
--    debajo del costo. No se puede mejorar: no cambia ningún precio ni la vigencia.
--  * Al pasar a caja rige el precio mejorado (es el precio congelado del presupuesto).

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

-- 1) Autoridad: solo el Dueño.
create or replace function business_internal.require_owner() returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.perfiles p where p.id=auth.uid() and p.activo and p.rol_id='dueno') then
  raise exception 'Solo el Dueño puede mejorar presupuestos.' using errcode='42501';
 end if;
end $$;

select pg_temp.patch_function('business_internal.authorize_operation(text)',array[
 $a$ when 'delivery.edit' then$a$,$b$ when 'quote.improve' then array[]::text[] when 'delivery.edit' then$b$,
 $a$ if permissions is null or (cardinality(permissions)>0$a$,$b$ if operation='quote.improve' then perform business_internal.require_owner();end if;
 if permissions is null or (cardinality(permissions)>0$b$]);

-- 2) La operación toca solo el presupuesto y sus líneas.
do $migration$
declare src text;
begin
 select pg_get_functiondef(p.oid) into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='operation_table_allowed';
 if position('"quote.improve"' in src)>0 then return;end if;
 if position('"delivery.edit":[' in src)=0 then raise exception 'operation_table_allowed no tiene la forma esperada';end if;
 execute replace(src,'"delivery.edit":[','"quote.improve":["presupuestos","presupuesto_items"],"delivery.edit":[');
end $migration$;

-- 3) Reglas por fila: qué puede cambiar la mejora y vigencia nueva sellada por el servidor.
select pg_temp.patch_function('business_internal.guard_critical_record(text,text,jsonb,jsonb)',array[
 $a$ if model_table='presupuestos' and old_row is not null then$a$,
 $b$ if model_table='presupuestos' and op='quote.improve' then
  if old_row is null or old_row->>'estado'<>'vigente' or new_row->>'estado' is distinct from 'vigente' then raise exception 'Solo se mejora un presupuesto vigente.' using errcode='42501';end if;
  if coalesce(old_row->'metadata'->'mejora'->>'estado','')<>'pedida' then raise exception 'Ese presupuesto no tiene un pedido de mejora pendiente.' using errcode='42501';end if;
  if coalesce(new_row->'metadata'->'mejora'->>'estado','') not in('mejorada','rechazada') then raise exception 'Respuesta de mejora inválida.' using errcode='22023';end if;
  if (v-array['metadata','fecha','fecha_vencimiento']) is distinct from (o-array['metadata','fecha','fecha_vencimiento'])
   or (coalesce(v->'metadata','{}')-array['mejora','descuentoPct','descuento','validezPrecio','hora','formaPago']) is distinct from (coalesce(o->'metadata','{}')-array['mejora','descuentoPct','descuento','validezPrecio','hora','formaPago'])
   then raise exception 'Mejorar un presupuesto solo cambia sus precios, el descuento y la respuesta.' using errcode='42501';end if;
  if new_row->'metadata'->'mejora'->>'estado'='mejorada' then
   new_row=new_row||jsonb_build_object('fecha',(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date,'fecha_vencimiento',((clock_timestamp()+interval '24 hours') at time zone 'America/Argentina/Buenos_Aires')::date);
   new_row=jsonb_set(new_row,'{metadata}',coalesce(new_row->'metadata','{}')||jsonb_build_object('hora',to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','HH24:MI'),'validezPrecio',jsonb_build_object('emitidoEn',clock_timestamp(),'venceEn',clock_timestamp()+interval '24 hours')));
  else
   -- No se puede mejorar: todo queda como estaba salvo la respuesta.
   new_row=new_row||jsonb_build_object('fecha',old_row->'fecha','fecha_vencimiento',old_row->'fecha_vencimiento');
   new_row=jsonb_set(new_row,'{metadata}',coalesce(old_row->'metadata','{}')||jsonb_build_object('mejora',new_row->'metadata'->'mejora'));
  end if;
  new_row=jsonb_set(new_row,'{metadata,mejora}',(new_row->'metadata'->'mejora')||jsonb_build_object('resueltaPorId',auth.uid(),'resueltaPor',actor,'resueltaEn',clock_timestamp()));
 end if;
 if model_table='presupuesto_items' and op='quote.improve' then
  if old_row is null or verb<>'UPDATE' then raise exception 'Mejorar un presupuesto no agrega ni quita artículos.' using errcode='42501';end if;
  if (v-array['precio','metadata']) is distinct from (o-array['precio','metadata']) then raise exception 'Mejorar un presupuesto solo cambia el precio de cada artículo.' using errcode='42501';end if;
  if not business_internal.finite_amount((new_row->>'precio')::numeric) or (new_row->>'precio')::numeric<0 then raise exception 'Precio inválido.' using errcode='22023';end if;
  -- El costo y los datos de la línea los conserva el servidor; se guarda el precio anterior como referencia.
  new_row=jsonb_set(new_row,'{metadata}',coalesce(old_row->'metadata','{}')||jsonb_build_object('precioLista',coalesce(old_row->'metadata'->'precioLista',old_row->'precio')));
 end if;
 -- Fuera de quote.improve nadie marca un presupuesto como mejorado (o no mejorable) ni cambia esa respuesta.
 if model_table='presupuestos' and op is distinct from 'quote.improve' and coalesce(new_row->'metadata'->'mejora'->>'estado','') in('mejorada','rechazada') and (new_row->'metadata'->'mejora') is distinct from (old_row->'metadata'->'mejora') then raise exception 'Solo el Dueño responde un pedido de mejora.' using errcode='42501';end if;
 if model_table='presupuestos' and old_row is not null and op is distinct from 'quote.improve' then$b$]);

-- 4) Validación del documento completo: responde un pedido, no cambia precios si no se mejora, recalcula el descuento
--    y no deja el presupuesto por debajo del costo.
select pg_temp.patch_function('business_internal.normalize_sales(jsonb)',array[
 $a$ -- Budgets also establish prices: they cannot be a bypass to zero-price sales.$a$,
 $b$ if business_internal.current_operation()='quote.improve' then
  for row_value in select distinct n from(
   select v->>'numero' n from jsonb_array_elements(coalesce(changes->'presupuestos'->'upsert','[]')) v
   union select v->>'presupuesto_id' from jsonb_array_elements(coalesce(changes->'presupuesto_items'->'upsert','[]')) v
  ) x where n is not null loop
   old_value=business_internal.operation_before('presupuestos',row_value.n);
   select to_jsonb(q) into value from public.presupuestos q where numero=row_value.n;
   if value is null or coalesce(old_value->'metadata'->'mejora'->>'estado','')<>'pedida' or coalesce(value->'metadata'->'mejora'->>'estado','') not in('mejorada','rechazada') then
    raise exception 'Mejorar un presupuesto exige responder su pedido de mejora.' using errcode='42501';end if;
   if value->'metadata'->'mejora'->>'estado'='rechazada' then
    if exists(select 1 from business_internal.changed_records('presupuesto_items') c where coalesce(c.after_value->>'presupuesto_id',c.before_value->>'presupuesto_id')=row_value.n and (c.before_value is null or c.after_value is null or (c.after_value->>'precio')::numeric is distinct from (c.before_value->>'precio')::numeric)) then
     raise exception 'Si no se mejora, los precios no cambian.' using errcode='42501';end if;
    continue;
   end if;
   pct=coalesce((value->'metadata'->>'descuentoPct')::numeric,0);
   if not business_internal.finite_amount(pct) or pct<0 or pct>100 then raise exception 'Descuento inválido.' using errcode='22023';end if;
   select round(coalesce(sum(cantidad*precio),0)),coalesce(sum(cantidad*coalesce((metadata->>'costo')::numeric,0)),0) into sub,discount_value
    from public.presupuesto_items where presupuesto_id=row_value.n;
   -- discount_value se usa primero como costo total del presupuesto.
   if sub-round(sub*pct/100)+0.5<discount_value then
    raise exception 'El presupuesto mejorado queda por debajo del costo (% contra un costo de %).',sub-round(sub*pct/100),round(discount_value) using errcode='22023';end if;
   update public.presupuestos set metadata=metadata||jsonb_build_object('descuentoPct',pct,'descuento',round(sub*pct/100)) where numero=row_value.n;
  end loop;
 end if;
 -- Budgets also establish prices: they cannot be a bypass to zero-price sales.$b$]);

revoke all on all functions in schema business_internal from public,anon,authenticated;
