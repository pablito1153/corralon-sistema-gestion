-- P0 (23/11/2026): anulación auditada de adelantos de sueldo y de pagos a proveedores.
-- Decisiones del dueño: solo Dueño y Administrador general, sin límite de tiempo, motivo obligatorio,
-- usuario/fecha/hora sellados por el servidor, nunca se borra ni se sobrescribe el original: se registra un
-- contra-asiento y la caja, los saldos y las liquidaciones quedan consistentes.
-- ESTADO: verificada en una base local descartable (supabase/tests/p0-anulaciones.sql); NO aplicada a producción.
-- Depende de 20261122120000 (topes de importe y sobrepago), que debe aplicarse antes.
--
-- Diseño:
--  * payroll.advance.void  marca el adelanto con metadata.anulado {motivo,por,porId,en}. Si el adelanto salió de la
--    caja (metadata.manualId), exige en la misma transacción un ingreso compensatorio que repone el efectivo.
--    El adelanto anulado deja de descontarse en las liquidaciones. Uno ya descontado no se anula.
--  * provider.void_payment agrega un asiento tipo 'reverso_pago' (suma deuda) vinculado al pago. Si el pago fue con
--    cheque: el propio emitido pasa a 'anulado'; el de terceros endosado vuelve a 'en_cartera'. Un cheque propio
--    ya debitado impide anular.
--  * Cada guardado es una sola transacción: si cualquier regla falla no queda nada aplicado.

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

-- 1) Autoridad: solo el Dueño y el Administrador general (no depende de permisos editables de roles).
create or replace function business_internal.require_void_authority() returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.perfiles p where p.id=auth.uid() and p.activo and p.rol_id in('dueno','admin_general')) then
  raise exception 'Solo el Dueño o el Administrador general pueden anular movimientos.' using errcode='42501';
 end if;
end $$;

-- 2) Las dos operaciones nuevas: se autorizan por la regla anterior y modifican solo sus tablas.
select pg_temp.patch_function('business_internal.authorize_operation(text)',array[
 $a$ when 'delivery.edit' then$a$,$b$ when 'payroll.advance.void' then array[]::text[] when 'provider.void_payment' then array[]::text[] when 'delivery.edit' then$b$,
 $a$ if permissions is null or (cardinality(permissions)>0$a$,$b$ if operation in('payroll.advance.void','provider.void_payment') then perform business_internal.require_void_authority();end if;
 if permissions is null or (cardinality(permissions)>0$b$]);
select pg_temp.patch_function('business_internal.operation_table_allowed(text,text)',array[
 $a$"payroll.advance":[$a$,$b$"payroll.advance.void":["adelantos_sueldo","movimientos_manuales","caja_movimientos"],"provider.void_payment":["movimientos_proveedor","cheques"],"payroll.advance":[$b$]);
-- Quien ya pasó la autoridad no necesita además los permisos de escritura de cada tabla (el control es la lista de tablas).
select pg_temp.patch_function('business_internal.apply_business_changes(jsonb,bigint,uuid)',array[
 $a$ if not allowed and business_internal.current_operation()='transport.settle'$a$,
 $b$ if not allowed and business_internal.current_operation() in('payroll.advance.void','provider.void_payment') then perform business_internal.require_void_authority();allowed=true;end if;
  if not allowed and business_internal.current_operation()='transport.settle'$b$]);

-- 3) Un cheque de terceros endosado vuelve a cartera únicamente dentro de la anulación del pago.
select pg_temp.patch_function('business_internal.guard_cheque_transition()',array[
 $a$or (old.estado='emitido' and new.estado in ('debitado','anulado')) then$a$,
 $b$or (old.estado='emitido' and new.estado in ('debitado','anulado'))
 or (old.estado='endosado' and new.estado='en_cartera' and coalesce(current_setting('peuser.operation',true),'')='provider.void_payment') then$b$]);

-- El contra-asiento de un adelanto es un asiento de la categoría Sueldos: se admite solo desde esta operación.
select pg_temp.patch_function('business_internal.validate_payment_links(text)',array[
 $a$operation not in('payroll.pay','payroll.advance','cash.reverse')$a$,$b$operation not in('payroll.pay','payroll.advance','payroll.advance.void','cash.reverse')$b$]);

-- 4) Liquidaciones: el adelanto anulado no se descuenta; la anulación puede tocar solo su metadata.anulado.
select pg_temp.patch_function('business_internal.validate_attendance_operation(text,jsonb)',array[
 $a$(coalesce(r.before_value->'metadata','{}')-'descontadoEn') is distinct from (coalesce(r.after_value->'metadata','{}')-'descontadoEn')$a$,
 $b$(coalesce(r.before_value->'metadata','{}')-case when operation='payroll.advance.void' then array['descontadoEn','anulado'] else array['descontadoEn'] end) is distinct from (coalesce(r.after_value->'metadata','{}')-case when operation='payroll.advance.void' then array['descontadoEn','anulado'] else array['descontadoEn'] end)$b$,
 $a$operation<>'payroll.pay' and business_internal.record_value(r.after_value)$a$,
 $b$operation not in('payroll.pay','payroll.advance.void') and business_internal.record_value(r.after_value)$b$,
 $a$and a.fecha between week_start and week_end and (a.metadata->>'descontadoEn' is null$a$,
 $b$and a.fecha between week_start and week_end and a.metadata->'anulado' is null and (a.metadata->>'descontadoEn' is null$b$]);

-- 5) Proveedores: el reverso de un pago es un tipo de asiento válido y suma deuda también en el control de OC cancelada.
select pg_temp.patch_function('business_internal.validate_provider_operations(text)',array[
 $a$not in('factura','pago','nota_credito')$a$,$b$not in('factura','pago','nota_credito','reverso_pago')$b$,
 $a$sum(case when m.tipo='factura' then m.total else -m.total end),0) from public.movimientos_proveedor m where m.oc_id=p->>'oc_id'$a$,
 $b$sum(case when m.tipo in('factura','reverso_pago') then m.total else -m.total end),0) from public.movimientos_proveedor m where m.oc_id=p->>'oc_id'$b$]);

-- 6) Reglas de las dos anulaciones.
create or replace function business_internal.validate_void_operations(operation text,operation_context jsonb) returns void
language plpgsql stable security definer set search_path='' as $$
declare r record;reason text=trim(coalesce(operation_context->>'reason',''));source_id text;m jsonb;pay jsonb;v jsonb;ch record;cheque_id text;new_manuals integer;
begin
 -- Nadie puede fabricar una anulación con otra operación.
 if operation<>'payroll.advance.void' and exists(select 1 from business_internal.changed_records('adelantos_sueldo') c where c.after_value->'metadata' ? 'anulado' and (c.before_value is null or not c.before_value->'metadata' ? 'anulado')) then
  raise exception 'La anulación de un adelanto exige su operación específica.' using errcode='42501';
 end if;
 if operation<>'provider.void_payment' and exists(select 1 from business_internal.changed_records('movimientos_proveedor') c where c.after_value->>'tipo'='reverso_pago') then
  raise exception 'La anulación de un pago exige su operación específica.' using errcode='42501';
 end if;

 if operation='payroll.advance.void' then
  perform business_internal.require_void_authority();
  if length(reason)<5 or length(reason)>1000 then raise exception 'Explicá el motivo de la anulación (de 5 a 1.000 caracteres).' using errcode='22023';end if;
  if (select count(*) from business_internal.changed_records('adelantos_sueldo'))<>1 then raise exception 'Se anula un adelanto por vez.' using errcode='22023';end if;
  for r in select * from business_internal.changed_records('adelantos_sueldo') loop
   if r.before_value is null then raise exception 'La anulación se aplica a un adelanto existente.' using errcode='42501';end if;
   if r.before_value->'metadata' ? 'anulado' then raise exception 'El adelanto ya está anulado.' using errcode='23505';end if;
   if coalesce(r.before_value->'metadata'->>'descontadoEn','')<>'' then raise exception 'El adelanto ya se descontó en una liquidación de sueldo; no se puede anular.' using errcode='42501';end if;
   if not (r.after_value->'metadata' ? 'anulado') then raise exception 'Falta registrar la anulación del adelanto.' using errcode='22023';end if;
   source_id=nullif(r.before_value->'metadata'->>'manualId','');
   select count(*) into new_manuals from business_internal.changed_records('movimientos_manuales') where before_value is null;
   if exists(select 1 from business_internal.changed_records('movimientos_manuales') where before_value is not null) then raise exception 'La anulación no modifica asientos de caja existentes.' using errcode='42501';end if;
   if source_id is null then
    if new_manuals<>0 then raise exception 'Este adelanto no tiene un movimiento de caja vinculado: no admite contra-asiento.' using errcode='42501';end if;
   else
    select to_jsonb(x) into m from public.movimientos_manuales x where x.id=source_id;
    if m is null or new_manuals<>1 then raise exception 'La anulación debe registrar un contra-asiento de caja que compense el adelanto.' using errcode='42501';end if;
    select c.after_value into v from business_internal.changed_records('movimientos_manuales') c where c.before_value is null;
    if v->>'tipo'<>'ingreso' or m->>'tipo'<>'egreso' or (v->>'monto')::numeric<>(m->>'monto')::numeric or (v->>'monto')::numeric<>(r.before_value->>'monto')::numeric
       or v->>'sucursal' is distinct from m->>'sucursal' or v->>'caja' is distinct from m->>'caja' or v->'metadata'->>'reversoDe' is distinct from source_id then
     raise exception 'El contra-asiento debe compensar exactamente el adelanto en la misma caja.' using errcode='42501';
    end if;
    if exists(select 1 from public.movimientos_manuales x where x.metadata->>'reversoDe'=source_id and x.id<>v->>'id') then raise exception 'El adelanto ya está anulado.' using errcode='23505';end if;
   end if;
  end loop;
 end if;

 if operation='provider.void_payment' then
  perform business_internal.require_void_authority();
  if length(reason)<5 or length(reason)>1000 then raise exception 'Explicá el motivo de la anulación (de 5 a 1.000 caracteres).' using errcode='22023';end if;
  if (select count(*) from business_internal.changed_records('movimientos_proveedor'))<>1 then raise exception 'Se anula un pago por vez.' using errcode='22023';end if;
  select c.after_value into v from business_internal.changed_records('movimientos_proveedor') c where c.before_value is null and c.after_value->>'tipo'='reverso_pago';
  if v is null then raise exception 'La anulación registra un único contra-asiento nuevo.' using errcode='42501';end if;
  select to_jsonb(x) into pay from public.movimientos_proveedor x where x.id=operation_context->>'paymentId';
  if pay is null or pay->>'tipo'<>'pago' then raise exception 'Solo se anula un pago registrado del proveedor.' using errcode='42501';end if;
  if v->'metadata'->>'anulaPagoId' is distinct from pay->>'id' then raise exception 'El contra-asiento debe indicar el pago que anula.' using errcode='22023';end if;
  if exists(select 1 from public.movimientos_proveedor x where x.tipo='reverso_pago' and x.metadata->>'anulaPagoId'=pay->>'id' and x.id<>v->>'id') then raise exception 'El pago ya está anulado.' using errcode='23505';end if;
  if v->>'proveedor_id' is distinct from pay->>'proveedor_id' or (v->>'total')::numeric is distinct from (pay->>'total')::numeric or v->>'oc_id' is distinct from pay->>'oc_id' or v->>'cheque_id' is distinct from pay->>'cheque_id' then
   raise exception 'El contra-asiento debe compensar exactamente el pago anulado (proveedor, importe, orden y cheque).' using errcode='42501';
  end if;
  cheque_id=pay->>'cheque_id';
  if cheque_id is null then
   if exists(select 1 from business_internal.changed_records('cheques')) then raise exception 'Este pago no tiene cheque: la anulación no modifica cheques.' using errcode='42501';end if;
  else
   if (select count(*) from business_internal.changed_records('cheques'))<>1 or not exists(select 1 from business_internal.changed_records('cheques') c where c.record_id=cheque_id and c.before_value is not null) then
    raise exception 'Al anular un pago con cheque, el cheque debe anularse o volver a cartera en la misma operación.' using errcode='42501';
   end if;
   select c.before_value as b,c.after_value as a into ch from business_internal.changed_records('cheques') c where c.record_id=cheque_id;
   if (business_internal.record_value(ch.a)-array['estado','endosado_a','historial','metadata']) is distinct from (business_internal.record_value(ch.b)-array['estado','endosado_a','historial','metadata']) then
    raise exception 'El cheque solo cambia de estado; su importe y datos originales no se modifican.' using errcode='42501';
   end if;
   if ch.b->>'tipo'='propio' then
    if ch.b->>'estado'='debitado' then raise exception 'El cheque propio ya se debitó: el dinero salió del banco y el pago no se puede anular.' using errcode='42501';end if;
    if ch.b->>'estado'<>'emitido' or ch.a->>'estado'<>'anulado' or ch.a->>'endosado_a' is distinct from ch.b->>'endosado_a' then raise exception 'El cheque propio emitido debe quedar anulado.' using errcode='42501';end if;
   elsif ch.b->>'tipo'='tercero' then
    if ch.b->>'estado'<>'endosado' or ch.b->>'endosado_a' is distinct from pay->>'proveedor_id' or ch.a->>'estado'<>'en_cartera' or ch.a->>'endosado_a' is not null then raise exception 'El cheque endosado debe volver a la cartera.' using errcode='42501';end if;
   else raise exception 'Tipo de cheque inválido.' using errcode='22023';end if;
  end if;
 end if;
end $$;

select pg_temp.patch_function('business_internal.validate_business_operation(text,jsonb,jsonb)',array[
 $a$ perform business_internal.validate_provider_operations(operation);$a$,
 $b$ perform business_internal.validate_provider_operations(operation);
 perform business_internal.validate_void_operations(operation,operation_context);$b$]);

-- 7) Sello del servidor: usuario, fecha y motivo no los decide el navegador.
create or replace function business_internal.stamp_void() returns trigger
language plpgsql security definer set search_path='' as $$
declare op text=business_internal.current_operation();ctx jsonb=coalesce(nullif(current_setting('peuser.operation_context',true),'')::jsonb,'{}'::jsonb);actor text;reason text=trim(coalesce(ctx->>'reason',''));stamp jsonb;pay_ref text;
begin
 if op not in('payroll.advance.void','provider.void_payment') then return new;end if;
 select nombre into actor from public.perfiles where id=auth.uid() and activo;
 stamp=jsonb_build_object('motivo',reason,'por',actor,'porId',auth.uid(),'en',clock_timestamp());
 if tg_table_name='adelantos_sueldo' and op='payroll.advance.void' and new.metadata ? 'anulado' then
  -- Una anulación ya registrada no se repisa (el validador además rechaza la doble anulación).
  if tg_op='UPDATE' and old.metadata ? 'anulado' then new.metadata=jsonb_set(new.metadata,'{anulado}',old.metadata->'anulado');
  else new.metadata=jsonb_set(new.metadata,'{anulado}',stamp);end if;
 elsif tg_table_name='movimientos_manuales' and op='payroll.advance.void' and tg_op='INSERT' then
  new.metadata=coalesce(new.metadata,'{}')||jsonb_build_object('motivoReverso',reason,'reversadoPorId',auth.uid(),'reversadoEn',clock_timestamp(),'anulacionAdelanto',true);
 elsif tg_table_name='movimientos_proveedor' and op='provider.void_payment' and tg_op='INSERT' and new.tipo='reverso_pago' then
  select comprobante into pay_ref from public.movimientos_proveedor where id=ctx->>'paymentId';
  new.usuario=actor;
  new.detalle='Anulación del pago '||coalesce(pay_ref,ctx->>'paymentId')||' · '||reason;
  new.metadata=coalesce(new.metadata,'{}')||jsonb_build_object('motivoAnulacion',reason,'anuladoPor',actor,'anuladoPorId',auth.uid(),'anuladoEn',clock_timestamp());
 end if;
 return new;
end $$;
drop trigger if exists security_void_stamp on public.adelantos_sueldo;
create trigger security_void_stamp before insert or update on public.adelantos_sueldo for each row execute function business_internal.stamp_void();
drop trigger if exists security_void_stamp on public.movimientos_manuales;
create trigger security_void_stamp before insert on public.movimientos_manuales for each row execute function business_internal.stamp_void();
drop trigger if exists security_void_stamp on public.movimientos_proveedor;
create trigger security_void_stamp before insert on public.movimientos_proveedor for each row execute function business_internal.stamp_void();

revoke all on all functions in schema business_internal from public,anon,authenticated;
