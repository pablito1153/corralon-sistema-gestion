-- Calculadoras de materiales: las cantidades y los materiales de cada rubro se configuran en el sistema
-- (configuracion_empresa.metadata.calculadoras) y se publican al catálogo junto con los datos de la empresa.
alter table public.catalog_business add column if not exists calculadoras jsonb not null default '{}';

create or replace function business_internal.sync_catalog_business() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.catalog_business(id,nombre,telefono,whatsapp,email,direccion,horarios,calculadoras) values(new.id,new.empresa,coalesce(new.telefono,''),coalesce(new.whatsapp_pedidos,''),coalesce(new.email,''),coalesce(new.direccion_fiscal,''),coalesce(new.horarios,'{}'),case when jsonb_typeof(new.metadata->'calculadoras')='object' then new.metadata->'calculadoras' else '{}' end)
 on conflict(id) do update set nombre=excluded.nombre,telefono=excluded.telefono,whatsapp=excluded.whatsapp,email=excluded.email,direccion=excluded.direccion,horarios=excluded.horarios,calculadoras=excluded.calculadoras;
 return new;
end; $$;
revoke all on function business_internal.sync_catalog_business() from public,anon,authenticated;

update public.catalog_business b set calculadoras=c.metadata->'calculadoras'
from public.configuracion_empresa c where c.id=b.id and jsonb_typeof(c.metadata->'calculadoras')='object';

grant select(calculadoras) on public.catalog_business to anon,authenticated;
