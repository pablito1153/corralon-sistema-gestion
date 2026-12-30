-- Catalog availability follows free physical stock, independently of the default procurement mode.
create function business_internal.product_catalog_availability(code text,on_request boolean)
returns text language sql stable security definer set search_path='' as $$
 select case when not coalesce(on_request,false) or exists(
  select 1 from public.stock_sucursal s join public.sucursales b on b.id=s.sucursal and b.activa
  where s.producto_codigo=code and round(coalesce(s.cantidad,0)-coalesce((
   select sum(greatest(coalesce(m.comprado,0)-coalesce(m.retirado,0),0))
   from public.acopio_materiales m join public.acopios a on a.id=m.acopio_id
   where m.codigo=code and a.sucursal=s.sucursal
  ),0),2)>0
 ) then 'stock' else 'encargo' end;
$$;
revoke all on function business_internal.product_catalog_availability(text,boolean) from public,anon,authenticated;

create or replace function business_internal.sync_catalog_product() returns trigger language plpgsql security definer set search_path='' as $$
declare category_id text;
begin
 if tg_op='DELETE' then delete from public.catalog_products where codigo=old.codigo;return old;end if;
 category_id='rubro-'||md5(new.categoria);
 insert into public.catalog_categories(id,nombre) values(category_id,new.categoria) on conflict(id) do update set nombre=excluded.nombre;
 insert into public.catalog_products(codigo,nombre,categoria,presentacion,unidad,descripcion,usos,observaciones,destacado,visible,disponibilidad,tiempo_entrega)
 values(new.codigo,new.nombre,category_id,coalesce(new.presentacion,new.unidad,''),coalesce(new.unidad,''),coalesce(new.descripcion,''),coalesce(new.usos,''),coalesce(new.observaciones,''),coalesce(new.destacado,false),coalesce(new.publicado,false) and new.estado='activo',business_internal.product_catalog_availability(new.codigo,new.por_encargo),coalesce(new.tiempo_entrega,''))
 on conflict(codigo) do update set nombre=excluded.nombre,categoria=excluded.categoria,presentacion=excluded.presentacion,unidad=excluded.unidad,descripcion=excluded.descripcion,usos=excluded.usos,observaciones=excluded.observaciones,destacado=excluded.destacado,visible=excluded.visible,disponibilidad=excluded.disponibilidad,tiempo_entrega=excluded.tiempo_entrega,updated_at=now();
 return new;
end; $$;

create function business_internal.refresh_product_catalog_availability(code text)
returns void language sql security definer set search_path='' as $$
 update public.catalog_products c set disponibilidad=business_internal.product_catalog_availability(p.codigo,p.por_encargo),updated_at=now()
 from public.productos p where c.codigo=code and p.codigo=code and c.disponibilidad is distinct from business_internal.product_catalog_availability(p.codigo,p.por_encargo);
$$;
revoke all on function business_internal.refresh_product_catalog_availability(text) from public,anon,authenticated;

create function business_internal.sync_stock_catalog_availability()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op<>'INSERT' then perform business_internal.refresh_product_catalog_availability(old.producto_codigo);end if;
 if tg_op<>'DELETE' then perform business_internal.refresh_product_catalog_availability(new.producto_codigo);end if;
 return null;
end $$;
create trigger stock_catalog_availability after insert or update or delete on public.stock_sucursal
for each row execute function business_internal.sync_stock_catalog_availability();

create function business_internal.sync_acopio_catalog_availability()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op<>'INSERT' then perform business_internal.refresh_product_catalog_availability(old.codigo);end if;
 if tg_op<>'DELETE' then perform business_internal.refresh_product_catalog_availability(new.codigo);end if;
 return null;
end $$;
create trigger acopio_material_catalog_availability after insert or update or delete on public.acopio_materiales
for each row execute function business_internal.sync_acopio_catalog_availability();

create function business_internal.sync_acopio_branch_catalog_availability()
returns trigger language plpgsql security definer set search_path='' as $$
declare code text;
begin
 for code in select distinct codigo from public.acopio_materiales where acopio_id=new.id loop
  perform business_internal.refresh_product_catalog_availability(code);
 end loop;
 return null;
end $$;
create trigger acopio_branch_catalog_availability after update of sucursal on public.acopios
for each row when(old.sucursal is distinct from new.sucursal) execute function business_internal.sync_acopio_branch_catalog_availability();

create function business_internal.sync_branch_stock_catalog_availability()
returns trigger language plpgsql security definer set search_path='' as $$
declare code text;
begin
 for code in select distinct producto_codigo from public.stock_sucursal where sucursal=new.id loop
  perform business_internal.refresh_product_catalog_availability(code);
 end loop;
 return null;
end $$;
create trigger branch_stock_catalog_availability after update of activa on public.sucursales
for each row when(old.activa is distinct from new.activa) execute function business_internal.sync_branch_stock_catalog_availability();
revoke all on function business_internal.sync_stock_catalog_availability() from public,anon,authenticated;
revoke all on function business_internal.sync_acopio_catalog_availability() from public,anon,authenticated;
revoke all on function business_internal.sync_acopio_branch_catalog_availability() from public,anon,authenticated;
revoke all on function business_internal.sync_branch_stock_catalog_availability() from public,anon,authenticated;

update public.catalog_products c set disponibilidad=business_internal.product_catalog_availability(p.codigo,p.por_encargo),updated_at=now()
from public.productos p where p.codigo=c.codigo and c.disponibilidad is distinct from business_internal.product_catalog_availability(p.codigo,p.por_encargo);
