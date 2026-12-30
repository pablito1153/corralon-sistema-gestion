-- 17/12/2026 · Número de cliente (1, 2, 3…), único, persistente y asignado por el servidor (nunca por el navegador).
-- Aditiva: no cambia importes ni movimientos. Los clientes existentes se numeran por fecha de alta.
-- «Consumidor final» (cliente del sistema) no lleva número.
alter table public.clientes add column if not exists numero integer;

update public.clientes c set numero=s.n
from (select id, row_number() over (order by created_at, orden, id) n from public.clientes where id<>'consumidor-final') s
where c.id=s.id and c.numero is null;

create unique index if not exists clientes_numero_uidx on public.clientes(numero);

create or replace function business_internal.cliente_asignar_numero() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
  if new.id='consumidor-final' then new.numero=null; return new; end if;
  -- Se serializan las altas de clientes; el número que ofrezca el navegador se ignora.
  perform pg_advisory_xact_lock(hashtextextended('cliente_numero',0));
  select coalesce(max(numero),0)+1 into new.numero from public.clientes;
 else
  -- El número no cambia nunca: una edición que no lo trae (o trae otro) conserva el asignado.
  new.numero=old.numero;
 end if;
 return new;
end $$;
revoke all on function business_internal.cliente_asignar_numero() from public,anon,authenticated;
drop trigger if exists cliente_asignar_numero on public.clientes;
create trigger cliente_asignar_numero before insert or update on public.clientes for each row execute function business_internal.cliente_asignar_numero();

-- El número viaja al sistema (solo lectura: lo asigna el servidor).
update business_internal.models set definition=jsonb_set(definition,'{columns,numero}','{"type":"integer","column":"numero","nullable":true}'::jsonb)
 where definition->>'table'='clientes' and not (definition->'columns') ? 'numero';
