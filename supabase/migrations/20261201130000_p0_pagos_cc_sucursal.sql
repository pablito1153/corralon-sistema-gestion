-- P0 · R32 (D15): pago de cuenta corriente en la sucursal de origen de la deuda.
--
-- * Un cobro asociado a una venta o pedido ya exige la caja de esa sucursal (validate_payment_links: «La caja no
--   coincide con el documento»). Esta migración no cambia ese control.
-- * Un pago general a cuenta (tipo cobro_cc, sin venta) se registra en la sucursal donde nació la deuda cuando esa
--   sucursal se puede determinar sin ambigüedad. Registrarlo en otra sucursal solo lo autoriza el Dueño, con motivo,
--   y queda en la auditoría.
-- * Si la deuda del cliente nace en varias sucursales, o no se puede ubicar el origen de algún movimiento, el
--   sistema NO inventa una regla de imputación: el pago se acepta en la sucursal del usuario y queda documentado.
--   (cuenta_corriente_movimientos no guarda la sucursal ni qué venta cancela cada pago.)

create or replace function business_internal.cc_origin_branches(client_id text,out branches text[],out unmapped integer)
language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(distinct o.suc) filter(where o.suc is not null),array[]::text[]),
        count(*) filter(where o.suc is null)::integer
 from (
  select (select v.sucursal from public.ventas v where x.comprobante='#'||v.numero::text
          union all select p.sucursal from public.pedidos_venta p where x.comprobante='PV-'||p.numero::text limit 1) suc
  from public.cuenta_corriente_movimientos x where x.cliente_id=cc_origin_branches.client_id and x.tipo='venta'
 ) o
$$;
revoke all on function business_internal.cc_origin_branches(text) from public,anon,authenticated;

create or replace function business_internal.cc_payment_branch_check(client_id text,branch text) returns void
language plpgsql security definer set search_path='' as $$
declare origin record;ctx jsonb;ex jsonb;reason text;req uuid=business_internal.current_request();
begin
 select * into origin from business_internal.cc_origin_branches(client_id);
 -- Origen ambiguo o desconocido: no se impone una imputación comercial.
 if origin.unmapped>0 or cardinality(origin.branches)<>1 or origin.branches[1]=branch then return;end if;
 ctx=coalesce(nullif(current_setting('peuser.operation_context',true),'')::jsonb,'{}'::jsonb);ex=ctx->'ccSucursal';
 if jsonb_typeof(ex) is distinct from 'object' or ex->>'clienteId' is distinct from client_id or ex->>'sucursal' is distinct from branch then
  raise exception 'El pago de cuenta corriente debe registrarse en la sucursal de origen de la deuda (%). Solo el Dueño puede autorizar otra sucursal.',origin.branches[1] using errcode='42501';
 end if;
 if not exists(select 1 from public.perfiles p where p.id=auth.uid() and p.rol_id='dueno') then
  raise exception 'Solo el Dueño puede autorizar el registro de un pago de cuenta corriente en otra sucursal.' using errcode='42501';
 end if;
 reason=btrim(coalesce(ex->>'motivo',''));
 if length(reason)<10 then raise exception 'La autorización exige un motivo (mínimo 10 caracteres).' using errcode='22023';end if;
 if length(reason)>500 then raise exception 'El motivo es demasiado largo.' using errcode='22023';end if;
 insert into public.auditoria(tabla,registro,operacion,usuario_id,antes,despues,solicitud_id,accion)
 values('clientes',client_id,'AUTORIZACION',auth.uid(),null,jsonb_build_object('sucursalOrigen',origin.branches[1],'sucursalPago',branch,'motivo',reason),req,'cc.pago_otra_sucursal');
end $$;
revoke all on function business_internal.cc_payment_branch_check(text,text) from public,anon,authenticated;

do $migration$
declare src text;args text;old_cond text;new_cond text;
begin
 old_cond:=$c$    if operation not in('account.collect','sale.collect') or medium in('Cuenta corriente','Saldo a favor','Nota de crédito') then raise exception 'Un pago de cuenta exige un ingreso real.' using errcode='42501';end if;$c$;
 new_cond:=old_cond||chr(10)||$c$    perform business_internal.cc_payment_branch_check(client_id,m->>'sucursal');$c$;
 select p.prosrc into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
 if position(new_cond in src)>0 then return;end if;
 if position(old_cond in src)=0 then raise exception 'validate_payment_links no tiene la forma esperada';end if;
 src=replace(src,old_cond,new_cond);
 select pg_get_function_identity_arguments(p.oid) into args from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
 execute format('create or replace function business_internal.validate_payment_links(%s) returns void language plpgsql security definer set search_path to %L as %L',args,'',src);
end $migration$;
