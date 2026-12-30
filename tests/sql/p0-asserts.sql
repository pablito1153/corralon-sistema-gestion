-- Aserciones para las pruebas SQL de P0. Requiere tests/sql/p0-helpers.sql.

-- Ejecuta una operación y exige que el servidor la RECHACE con el sqlstate (y mensaje) esperados; la revisión no avanza.
create or replace function pg_temp.expect_denied(who integer,op text,changes jsonb,ctx jsonb,expected_state text,message_like text,label text) returns void language plpgsql as $$
declare before_rev bigint=pg_temp.rev();
begin
 perform pg_temp.login(who);
 begin
  perform public.commit_business_operation(op,changes,before_rev,gen_random_uuid(),ctx);
 exception when others then
  if sqlstate is distinct from expected_state or sqlerrm not like message_like then raise exception '[%] se esperaba % «%» pero llegó % «%»',label,expected_state,message_like,sqlstate,sqlerrm;end if;
  if pg_temp.rev()<>before_rev then raise exception '[%] el rechazo no fue atómico: la revisión cambió',label;end if;
  return;
 end;
 raise exception '[%] la operación fue ACEPTADA y debía rechazarse',label;
end$$;

-- Ejecuta una operación y exige que sea ACEPTADA; devuelve la respuesta.
create or replace function pg_temp.expect_ok(who integer,op text,changes jsonb,ctx jsonb,label text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
 perform pg_temp.login(who);
 begin
  r=public.commit_business_operation(op,changes,pg_temp.rev(),gen_random_uuid(),ctx);
 exception when others then raise exception '[%] se esperaba aceptación pero llegó % «%»',label,sqlstate,sqlerrm;end;
 return r;
end$$;

-- Saldo de cuenta corriente de un cliente (deuda positiva), con la misma convención que el sistema.
create or replace function pg_temp.cc_balance(client text) returns numeric language sql as $$
 select coalesce(sum(case when tipo='venta' then monto else -monto end),0) from public.cuenta_corriente_movimientos where cliente_id=client$$;
