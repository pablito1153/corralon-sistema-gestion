-- Public catalog is a projection of the administrative inventory, with explicit public copy.
create or replace function public.project_business_catalog() returns trigger language plpgsql security definer set search_path='' as $$
declare item jsonb; category_id text; category_name text;
begin
 for item in select value from jsonb_array_elements(new.data->'productos') loop
  category_name=coalesce(item->>'categoria','Sin categoría');
  select id into category_id from public.catalog_categories where lower(nombre)=lower(category_name) order by orden limit 1;
  if category_id is null then
   category_id='rubro-'||md5(category_name);
   insert into public.catalog_categories(id,nombre) values(category_id,category_name) on conflict(id) do nothing;
  end if;
  insert into public.catalog_products(codigo,nombre,categoria,presentacion,unidad,descripcion,usos,observaciones,destacado,visible,disponibilidad,tiempo_entrega)
  values(item->>'codigo',item->>'nombre',category_id,coalesce(item->>'presentacion',item->>'unidad',''),coalesce(item->>'unidad',''),coalesce(item->>'descripcion',''),coalesce(item->>'usos',''),coalesce(item->>'observaciones',''),coalesce((item->>'destacado')::boolean,false),coalesce((item->>'publicado')::boolean,false) and coalesce(item->>'estado','activo')='activo',case when (item->>'porEncargo')::boolean then 'encargo' else 'stock' end,coalesce(item->>'tiempoEntrega',''))
  on conflict(codigo) do update set
   nombre=excluded.nombre,categoria=excluded.categoria,unidad=excluded.unidad,
   presentacion=case when item?'presentacion' then excluded.presentacion else public.catalog_products.presentacion end,
   descripcion=case when item?'descripcion' then excluded.descripcion else public.catalog_products.descripcion end,
   usos=case when item?'usos' then excluded.usos else public.catalog_products.usos end,
   observaciones=case when item?'observaciones' then excluded.observaciones else public.catalog_products.observaciones end,
   destacado=case when item?'destacado' then excluded.destacado else public.catalog_products.destacado end,
   visible=excluded.visible,disponibilidad=excluded.disponibilidad,tiempo_entrega=excluded.tiempo_entrega,updated_at=now();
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

-- An authenticated administrator may classify inquiries, without changing their contents.
grant update(estado) on public.catalog_inquiries to authenticated;
create policy inquiries_update_admin on public.catalog_inquiries for update to authenticated
 using((select public.is_business_admin())) with check((select public.is_business_admin()));
