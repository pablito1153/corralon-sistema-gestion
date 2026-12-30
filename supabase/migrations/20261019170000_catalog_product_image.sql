-- Foto pública del artículo: se carga en la ficha web (productos.metadata.imagen) y el catálogo la muestra en lugar de la ilustración.
-- Solo se publican direcciones https sin espacios ni comillas, para que no se pueda inyectar nada en el atributo src.
create or replace function pg_temp.patch_function(signature text,replacements text[]) returns void language plpgsql as $$
declare d text=pg_get_functiondef(signature::regprocedure);i int;
begin
 for i in 1..array_length(replacements,1) by 2 loop
  if position(replacements[i+1] in d)>0 and position(replacements[i] in d)=0 then continue;end if;
  if position(replacements[i] in d)=0 then raise exception 'Patrón no encontrado en %: %',signature,replacements[i];end if;
  d=replace(d,replacements[i],replacements[i+1]);
 end loop;
 execute d;
end $$;

alter table public.catalog_products add column if not exists imagen text not null default '';

create or replace function business_internal.catalog_image(metadata jsonb) returns text language sql immutable set search_path='' as $$
 select case when metadata->>'imagen' ~ '^https://[^\s"''<>]{1,990}$' then metadata->>'imagen' else '' end;
$$;
revoke all on function business_internal.catalog_image(jsonb) from public,anon,authenticated;

select pg_temp.patch_function('business_internal.sync_catalog_product()',array[
 $a$destacado,visible,disponibilidad,tiempo_entrega)
 values($a$,$b$destacado,visible,disponibilidad,tiempo_entrega,imagen)
 values($b$,
 $a$business_internal.product_catalog_availability(new.codigo,new.por_encargo),coalesce(new.tiempo_entrega,''))$a$,
 $b$business_internal.product_catalog_availability(new.codigo,new.por_encargo),coalesce(new.tiempo_entrega,''),business_internal.catalog_image(new.metadata))$b$,
 $a$tiempo_entrega=excluded.tiempo_entrega,updated_at=now();$a$,$b$tiempo_entrega=excluded.tiempo_entrega,imagen=excluded.imagen,updated_at=now();$b$]);

update public.catalog_products c set imagen=business_internal.catalog_image(p.metadata)
from public.productos p where p.codigo=c.codigo and c.imagen is distinct from business_internal.catalog_image(p.metadata);

grant select(imagen) on public.catalog_products to anon,authenticated;
