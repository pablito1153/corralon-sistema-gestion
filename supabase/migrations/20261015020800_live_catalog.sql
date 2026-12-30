-- Public data is derived exclusively from real product/branch/configuration tables.
drop trigger if exists sync_public_catalog on public.business_snapshots;
drop function if exists public.project_business_catalog();
drop function if exists public.load_business_snapshot();
drop function if exists public.save_business_snapshot(jsonb,bigint);
drop function if exists public.publish_catalog(jsonb,jsonb);
do $$ begin if exists(select 1 from public.business_snapshots) then raise exception 'Hay un estado anterior para revisar antes de retirarlo.';end if;end; $$;
drop table public.business_snapshots;

create or replace function public.is_business_admin() returns boolean language sql stable security definer set search_path='' as $$
 select public.business_can('articulosGestionar') or public.business_can('module:pedidos');
$$;
revoke all on function public.is_business_admin() from public,anon,authenticated;
grant execute on function public.is_business_admin() to authenticated;

create function business_internal.sync_catalog_product() returns trigger language plpgsql security definer set search_path='' as $$
declare category_id text;
begin
 if tg_op='DELETE' then delete from public.catalog_products where codigo=old.codigo;return old;end if;
 category_id='rubro-'||md5(new.categoria);
 insert into public.catalog_categories(id,nombre) values(category_id,new.categoria) on conflict(id) do update set nombre=excluded.nombre;
 insert into public.catalog_products(codigo,nombre,categoria,presentacion,unidad,descripcion,usos,observaciones,destacado,visible,disponibilidad,tiempo_entrega)
 values(new.codigo,new.nombre,category_id,coalesce(new.presentacion,new.unidad,''),coalesce(new.unidad,''),coalesce(new.descripcion,''),coalesce(new.usos,''),coalesce(new.observaciones,''),coalesce(new.destacado,false),coalesce(new.publicado,false) and new.estado='activo',case when new.por_encargo then 'encargo' else 'stock' end,coalesce(new.tiempo_entrega,''))
 on conflict(codigo) do update set nombre=excluded.nombre,categoria=excluded.categoria,presentacion=excluded.presentacion,unidad=excluded.unidad,descripcion=excluded.descripcion,usos=excluded.usos,observaciones=excluded.observaciones,destacado=excluded.destacado,visible=excluded.visible,disponibilidad=excluded.disponibilidad,tiempo_entrega=excluded.tiempo_entrega,updated_at=now();
 return new;
end; $$;
create trigger publish_catalog_product after insert or update or delete on public.productos for each row execute function business_internal.sync_catalog_product();

create function business_internal.sync_catalog_branch() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then delete from public.catalog_branches where id=old.id;return old;end if;
 insert into public.catalog_branches(id,nombre,direccion,localidad,telefono,activa) values(new.id,new.nombre,coalesce(new.direccion,''),coalesce(new.localidad,''),coalesce(new.telefono,''),new.activa)
 on conflict(id) do update set nombre=excluded.nombre,direccion=excluded.direccion,localidad=excluded.localidad,telefono=excluded.telefono,activa=excluded.activa;
 return new;
end; $$;
create trigger publish_catalog_branch after insert or update or delete on public.sucursales for each row execute function business_internal.sync_catalog_branch();

create table public.catalog_business(id text primary key,nombre text not null,telefono text not null default '',whatsapp text not null default '',email text not null default '',direccion text not null default '',horarios jsonb not null default '{}');
alter table public.catalog_business enable row level security;
revoke all on public.catalog_business from public,anon,authenticated;
grant select on public.catalog_business to anon,authenticated;
create policy public_business_contact on public.catalog_business for select to anon,authenticated using(true);
create function business_internal.sync_catalog_business() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.catalog_business(id,nombre,telefono,whatsapp,email,direccion,horarios) values(new.id,new.empresa,coalesce(new.telefono,''),coalesce(new.whatsapp_pedidos,''),coalesce(new.email,''),coalesce(new.direccion_fiscal,''),coalesce(new.horarios,'{}'))
 on conflict(id) do update set nombre=excluded.nombre,telefono=excluded.telefono,whatsapp=excluded.whatsapp,email=excluded.email,direccion=excluded.direccion,horarios=excluded.horarios;
 return new;
end; $$;
create trigger publish_catalog_business after insert or update on public.configuracion_empresa for each row execute function business_internal.sync_catalog_business();
insert into public.catalog_business(id,nombre,telefono,whatsapp,email,direccion,horarios) select id,empresa,coalesce(telefono,''),coalesce(whatsapp_pedidos,''),coalesce(email,''),coalesce(direccion_fiscal,''),coalesce(horarios,'{}') from public.configuracion_empresa;
revoke all on all functions in schema business_internal from public,anon,authenticated;

-- Exact demo records are removed below. A backup was made before this migration.
delete from public.catalog_products p using (values ('0001','Cemento Holcim 50 kg'),('0002','Cemento Loma Negra 50 kg'),('0003','Cal hidratada 25 kg'),('0004','Cal aérea 25 kg'),('0005','Ladrillo hueco 12x18x33'),('0006','Ladrillo hueco 18x18x33'),('0007','Ladrillo común de campo'),('0008','Ladrillo hueco 8x18x33'),('0009','Arena gruesa'),('0010','Arena fina'),('0011','Piedra partida 6-20'),('0012','Piedra partida 20-40'),('0013','Tosca compactada'),('0014','Hierro ADN 420 6 mm x 12 m'),('0015','Hierro ADN 420 8 mm x 12 m'),('0016','Hierro ADN 420 10 mm x 12 m'),('0017','Hierro ADN 420 12 mm x 12 m'),('0018','Malla Sima 15x15 6mm'),('0020','Placa de yeso estándar 12,5mm'),('0021','Placa de yeso resistente humedad'),('0022','Perfil montante 70mm'),('0023','Perfil solera 70mm'),('0024','Masilla para juntas 25kg'),('0025','Adhesivo para cerámicos 30kg'),('0026','Adhesivo flexible 25kg'),('0027','Pastina premium 5kg'),('0028','Membrana asfáltica 4mm rollo 10m'),('0029','Membrana líquida 20kg'),('0030','Hidrófugo para pared 20L'),('0031','Pala punta cuadrada'),('0032','Carretilla reforzada 65L'),('0033','Cuchara de albañil nº10'),('0034','Nivel de burbuja 60cm'),('0035','Hormigonera 150L monofásica'),('0036','Hierro ADN 420 25 mm x 12 m'),('0037','Cemento blanco 25 kg'),('0038','Membrana líquida color teja 20kg'),('0039','Compactadora a placa a explosión'),('0040','Látex interior blanco 20L'),('0041','Látex exterior 20L'),('0042','Esmalte sintético convertidor 4L'),('0043','Cerámico piso 30x30 cm'),('0044','Porcelanato 60x60 cm'),('0045','Cerámico pared 20x30 cm')) as demo(codigo,nombre) where p.codigo=demo.codigo and p.nombre=demo.nombre and not exists(select 1 from public.productos real where real.codigo=p.codigo);
delete from public.catalog_categories c where not exists(select 1 from public.catalog_products p where p.categoria=c.id);
