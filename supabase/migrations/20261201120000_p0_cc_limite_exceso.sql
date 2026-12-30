-- P0 · R24 + X1 (D12): límite de cuenta corriente y autorización puntual de excesos.
--
-- Reglas:
--   * Solo Dueño y Administrador general modifican el límite (ctaCteLimite) y autorizan un exceso (ctaCteExceder).
--   * Un exceso se autoriza por operación: motivo obligatorio, no cambia el límite del cliente, se registra con
--     usuario, fecha, límite vigente, saldo anterior, importe, saldo resultante y exceso, y no se puede reutilizar.
--   * Los saldos históricos que ya superan el límite no se tocan: los pagos que los reducen siguen permitidos y solo
--     se bloquean los nuevos incrementos no autorizados.
--   * La validación es transaccional: bloquea la fila del cliente y se ejecuta dentro de la misma operación que
--     escribe la deuda (que ya está serializada por el candado global de commit_business_operation).
--
-- Recuperación: ver docs/P0-TESTING-CORRECCIONES-RECUPERACION.md (la tabla nueva es solo de registro; borrar la
-- migración no afecta ventas, pagos ni saldos).

-- 1) Permisos. El Dueño pasa business_can() siempre; se agrega al arreglo solo para que la matriz de roles lo muestre.
update public.roles set acciones=array_append(acciones,'ctaCteExceder') where id in('admin_general','dueno') and not('ctaCteExceder'=any(acciones));
update public.roles set acciones=array_remove(acciones,'ctaCteLimite') where id not in('dueno','admin_general') and 'ctaCteLimite'=any(acciones);

-- Ningún otro rol puede recibir estos dos permisos, ni por la API ni desde la matriz de roles.
create or replace function business_internal.protect_credit_permissions() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then return new;end if;
 if new.id not in('dueno','admin_general') and (new.acciones && array['ctaCteLimite','ctaCteExceder']::text[]) then
  raise exception 'Fijar el límite de cuenta corriente y autorizar excesos es exclusivo del Dueño y del Administrador general.' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function business_internal.protect_credit_permissions() from public,anon,authenticated;
drop trigger if exists protect_credit_permissions on public.roles;
create trigger protect_credit_permissions before insert or update on public.roles
for each row execute function business_internal.protect_credit_permissions();

-- 2) Registro de autorizaciones. Solo escribe el servidor (security definer); es de solo agregar.
create table if not exists public.cc_excesos_autorizados(
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null,
 cliente_id text not null,
 operacion text not null,
 referencia_tipo text not null,
 referencia text not null,
 motivo text not null check(length(btrim(motivo))>=10),
 usuario_id uuid not null,
 usuario_nombre text,
 fecha timestamptz not null default now(),
 limite numeric not null,
 saldo_anterior numeric not null,
 importe numeric not null check(importe>0),
 saldo_resultante numeric not null,
 exceso numeric not null check(exceso>0),
 constraint cc_excesos_una_por_solicitud unique(request_id,cliente_id),
 constraint cc_excesos_sin_reutilizar unique(referencia_tipo,referencia)
);
alter table public.cc_excesos_autorizados enable row level security;
revoke all on public.cc_excesos_autorizados from public,anon,authenticated;
grant select on public.cc_excesos_autorizados to authenticated;
drop policy if exists cc_excesos_lectura on public.cc_excesos_autorizados;
create policy cc_excesos_lectura on public.cc_excesos_autorizados for select to authenticated using (public.business_can('ctaCteExceder'));
create index if not exists cc_excesos_cliente_idx on public.cc_excesos_autorizados(cliente_id,fecha desc);

create or replace function business_internal.cc_excesos_inmutable() returns trigger
language plpgsql security definer set search_path='' as $$
begin raise exception 'Las autorizaciones de exceso son un registro histórico y no se modifican.' using errcode='42501';end $$;
revoke all on function business_internal.cc_excesos_inmutable() from public,anon,authenticated;
drop trigger if exists cc_excesos_inmutable on public.cc_excesos_autorizados;
create trigger cc_excesos_inmutable before update or delete on public.cc_excesos_autorizados
for each row execute function business_internal.cc_excesos_inmutable();

-- 3) Validación del límite para una operación que registra deuda a cuenta corriente.
create or replace function business_internal.cc_check_limit(client_id text) returns void
language plpgsql security definer set search_path='' as $$
declare lim numeric;bal numeric;delta numeric;prior numeric;excess numeric;
 req uuid=business_internal.current_request();op text=business_internal.current_operation();
 ctx jsonb;ex jsonb;reason text;ref text;actor text;
begin
 -- Fila del cliente bloqueada: una modificación de límite o una venta concurrente espera a esta operación.
 select limite_credito into lim from public.clientes where id=client_id for update;
 if coalesce(lim,0)<=0 then raise exception 'Cuenta corriente no habilitada o límite excedido.' using errcode='42501';end if;
 select coalesce(sum(case when x.tipo='venta' then x.monto else -x.monto end),0) into bal from public.cuenta_corriente_movimientos x where x.cliente_id=client_id;
 select coalesce(sum(case when x.after_value->>'tipo'='venta' then (x.after_value->>'monto')::numeric else -(x.after_value->>'monto')::numeric end),0) into delta
  from business_internal.changed_records('cuenta_corriente_movimientos') x where x.before_value is null and x.after_value->>'cliente_id'=client_id;
 prior=bal-delta;
 -- Pagos y operaciones que no aumentan la deuda, o que la dejan dentro del límite: sin autorización.
 if delta<=0 or bal<=lim then return;end if;
 if exists(select 1 from public.cc_excesos_autorizados a where a.request_id=req and a.cliente_id=client_id) then return;end if;
 ctx=coalesce(nullif(current_setting('peuser.operation_context',true),'')::jsonb,'{}'::jsonb);ex=ctx->'ccExceso';
 if jsonb_typeof(ex) is distinct from 'object' or ex->>'clienteId' is distinct from client_id then
  raise exception 'La operación supera el límite de cuenta corriente del cliente y requiere la autorización del Dueño o del Administrador general.' using errcode='42501';
 end if;
 if not public.business_can('ctaCteExceder') or not exists(select 1 from public.perfiles p where p.id=auth.uid() and p.rol_id in('dueno','admin_general')) then
  raise exception 'Solo el Dueño o el Administrador general pueden autorizar un exceso del límite.' using errcode='42501';
 end if;
 reason=btrim(coalesce(ex->>'motivo',''));
 if length(reason)<10 then raise exception 'La autorización de un exceso exige un motivo (mínimo 10 caracteres).' using errcode='22023';end if;
 if length(reason)>500 then raise exception 'El motivo es demasiado largo.' using errcode='22023';end if;
 -- Referencia: el primer cobro a cuenta de esta solicitud; si no hay, la propia solicitud. No se reutiliza.
 select min(r.record_id) into ref from business_internal.changed_records('movimientos_caja') r
  where r.before_value is null and r.after_value->>'medio_pago'='Cuenta corriente';
 excess=bal-greatest(lim,prior);
 select nombre into actor from public.perfiles where id=auth.uid();
 insert into public.cc_excesos_autorizados(request_id,cliente_id,operacion,referencia_tipo,referencia,motivo,usuario_id,usuario_nombre,limite,saldo_anterior,importe,saldo_resultante,exceso)
 values(req,client_id,op,case when ref is null then 'solicitud' else 'movimiento_caja' end,coalesce(ref,req::text),reason,auth.uid(),actor,lim,prior,delta,bal,excess);
 insert into public.auditoria(tabla,registro,operacion,usuario_id,antes,despues,solicitud_id,accion)
 values('clientes',client_id,'AUTORIZACION',auth.uid(),null,jsonb_build_object('limite',lim,'saldoAnterior',prior,'importe',delta,'saldoResultante',bal,'exceso',excess,'motivo',reason),req,'cc.exceso');
end $$;
revoke all on function business_internal.cc_check_limit(text) from public,anon,authenticated;

-- 4) La validación de vínculos de pago delega en la nueva función.
do $migration$
declare src text;args text;old_cond text;new_cond text;
begin
 old_cond:=$c$    if medium='Cuenta corriente' and (coalesce(limit_value,0)<=0 or (balance>limit_value and not public.business_can('ctaCteLimite'))) then raise exception 'Cuenta corriente no habilitada o límite excedido.' using errcode='42501';end if;$c$;
 new_cond:=$c$    if medium='Cuenta corriente' then perform business_internal.cc_check_limit(client_id);end if;$c$;
 select p.prosrc into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
 if position(new_cond in src)>0 then return;end if;
 if position(old_cond in src)=0 then raise exception 'validate_payment_links no tiene la forma esperada';end if;
 src=replace(src,old_cond,new_cond);
 select pg_get_function_identity_arguments(p.oid) into args from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
 execute format('create or replace function business_internal.validate_payment_links(%s) returns void language plpgsql security definer set search_path to %L as %L',args,'',src);
end $migration$;
