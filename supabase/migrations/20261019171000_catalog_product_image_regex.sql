-- Postgres limita las repeticiones de una expresión regular a 255: el largo se controla aparte.
create or replace function business_internal.catalog_image(metadata jsonb) returns text language sql immutable set search_path='' as $$
 select case when metadata->>'imagen' ~ '^https://[^\s"''<>]+$' and length(metadata->>'imagen')<=1000 then metadata->>'imagen' else '' end;
$$;
revoke all on function business_internal.catalog_image(jsonb) from public,anon,authenticated;
update public.catalog_products c set imagen=business_internal.catalog_image(p.metadata)
from public.productos p where p.codigo=c.codigo and c.imagen is distinct from business_internal.catalog_image(p.metadata);
