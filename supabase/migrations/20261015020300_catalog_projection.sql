create table public.catalog_branches (
 id text primary key, nombre text not null, direccion text not null default '', localidad text not null default '', telefono text not null default '', activa boolean not null default true
);
alter table public.catalog_branches enable row level security;
revoke all on public.catalog_branches from anon,authenticated;
grant select on public.catalog_branches to anon,authenticated;
create policy branches_public on public.catalog_branches for select to anon,authenticated using(activa);
create function public.project_business_catalog() returns trigger language plpgsql security definer set search_path='' as $$
declare item jsonb; category_id text; category_name text;
begin
 for item in select value from jsonb_array_elements(new.data->'productos') loop
  category_name=coalesce(item->>'categoria','Sin categoría');
  select id into category_id from public.catalog_categories where lower(nombre)=lower(category_name) order by orden limit 1;
  if category_id is null then
   category_id='rubro-'||md5(category_name);
   insert into public.catalog_categories(id,nombre) values(category_id,category_name) on conflict(id) do nothing;
  end if;
  insert into public.catalog_products(codigo,nombre,categoria,presentacion,unidad,visible,disponibilidad,tiempo_entrega)
  values(item->>'codigo',item->>'nombre',category_id,coalesce(item->>'presentacion',item->>'unidad',''),coalesce(item->>'unidad',''),coalesce((item->>'publicado')::boolean,false) and coalesce(item->>'estado','activo')='activo',case when (item->>'porEncargo')::boolean then 'encargo' else 'stock' end,coalesce(item->>'tiempoEntrega',''))
  on conflict(codigo) do update set nombre=excluded.nombre,categoria=excluded.categoria,unidad=excluded.unidad,visible=excluded.visible,disponibilidad=excluded.disponibilidad,tiempo_entrega=excluded.tiempo_entrega,updated_at=now();
 end loop;
 update public.catalog_products set visible=false where codigo not in(select value->>'codigo' from jsonb_array_elements(new.data->'productos'));
 if jsonb_typeof(new.data->'sucursales')='array' then
  update public.catalog_branches set activa=false;
  insert into public.catalog_branches(id,nombre,direccion,localidad,telefono,activa)
  select b->>'id',b->>'nombre',coalesce(b->>'direccion',''),coalesce(b->>'localidad',''),coalesce(b->>'telefono',''),coalesce((b->>'activa')::boolean,true) from jsonb_array_elements(new.data->'sucursales') b
  on conflict(id) do update set nombre=excluded.nombre,direccion=excluded.direccion,localidad=excluded.localidad,telefono=excluded.telefono,activa=excluded.activa;
 end if;
 return new;
end; $$;
revoke all on function public.project_business_catalog() from public,anon,authenticated;
create trigger sync_public_catalog after insert or update of data on public.business_snapshots for each row execute function public.project_business_catalog();
