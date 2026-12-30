-- P4 · R33 · Número de orden de cada movimiento dentro de SU cuenta corriente (1, 2, 3…), único, persistente y asignado
-- por el servidor (nunca por el navegador). Aditiva y reversible: no cambia ningún importe ni fecha ni movimiento.
-- Orden de la renumeración histórica: created_at, orden, id (el mismo criterio cronológico que usa la ficha).
alter table public.cuenta_corriente_movimientos add column if not exists numero integer;

update public.cuenta_corriente_movimientos m set numero=s.n
from (select id, row_number() over (partition by cliente_id order by created_at, orden, id) n from public.cuenta_corriente_movimientos) s
where m.id=s.id and m.numero is null;

create unique index if not exists cuenta_corriente_movimientos_cliente_numero_uidx on public.cuenta_corriente_movimientos(cliente_id, numero);

create or replace function business_internal.cc_asignar_numero() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
  -- El cliente de la cuenta se bloquea para serializar las altas de esa cuenta; el número ofrecido por el navegador se ignora.
  perform pg_advisory_xact_lock(hashtextextended('cc_numero:'||new.cliente_id,0));
  select coalesce(max(numero),0)+1 into new.numero from public.cuenta_corriente_movimientos where cliente_id=new.cliente_id;
 elsif new.numero is distinct from old.numero then
  raise exception 'El número de orden de un movimiento de cuenta corriente no se puede modificar.' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function business_internal.cc_asignar_numero() from public,anon,authenticated;
drop trigger if exists cc_asignar_numero on public.cuenta_corriente_movimientos;
create trigger cc_asignar_numero before insert or update on public.cuenta_corriente_movimientos for each row execute function business_internal.cc_asignar_numero();

-- El número viaja al cliente (solo lectura: el servidor lo asigna y no admite cambios).
update business_internal.models set definition=jsonb_set(definition,'{columns,numero}','{"type":"integer","column":"numero"}'::jsonb)
 where definition->>'table'='cuenta_corriente_movimientos' and not (definition->'columns') ? 'numero';
