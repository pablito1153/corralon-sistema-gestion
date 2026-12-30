-- Peuser: shared business snapshot and explicitly public catalog.
-- No credentials or demo sessions are persisted in Supabase.
create table public.business_members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 role text not null check (role in ('owner','admin')),
 created_at timestamptz not null default now()
);
create table public.business_snapshots (
 id boolean primary key default true check (id),
 data jsonb not null check (jsonb_typeof(data)='object'),
 revision bigint not null default 1,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id)
);
create table public.catalog_categories (
 id text primary key, nombre text not null, icono text not null default '', orden integer not null default 0
);
create table public.catalog_products (
 codigo text primary key, nombre text not null,
 categoria text not null references public.catalog_categories(id),
 presentacion text not null default '', unidad text not null default '',
 descripcion text not null default '', usos text not null default '', observaciones text not null default '',
 destacado boolean not null default false, visible boolean not null default true,
 disponibilidad text not null default 'stock' check (disponibilidad in ('stock','encargo')),
 tiempo_entrega text not null default '', updated_at timestamptz not null default now()
);
create index catalog_products_category_idx on public.catalog_products(categoria) where visible;
create table public.catalog_inquiries (
 id uuid primary key default gen_random_uuid(),
 nombre text not null check (char_length(nombre) between 1 and 160),
 telefono text not null default '', email text not null default '',
 mensaje text not null check (char_length(mensaje)<=8000),
 producto_codigo text, cantidad text not null default '',
 origen text not null check (origen in ('contacto','producto','calculadora')),
 estado text not null default 'nueva' check (estado in ('nueva','atendida','archivada')),
 created_at timestamptz not null default now()
);
create index catalog_inquiries_created_idx on public.catalog_inquiries(created_at desc);
alter table public.business_members enable row level security;
alter table public.business_snapshots enable row level security;
alter table public.catalog_categories enable row level security;
alter table public.catalog_products enable row level security;
alter table public.catalog_inquiries enable row level security;
create function public.is_business_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.business_members where user_id=(select auth.uid()) and role in ('owner','admin'));
$$;
revoke all on function public.is_business_admin() from public;
grant execute on function public.is_business_admin() to authenticated;
create policy members_read_self on public.business_members for select to authenticated using (user_id=(select auth.uid()));
create policy catalog_categories_public on public.catalog_categories for select to anon,authenticated using (true);
create policy catalog_products_public on public.catalog_products for select to anon,authenticated using (visible);
create policy catalog_products_admin on public.catalog_products for select to authenticated using ((select public.is_business_admin()));
create policy inquiries_admin on public.catalog_inquiries for select to authenticated using ((select public.is_business_admin()));
revoke all on public.business_members,public.business_snapshots,public.catalog_categories,public.catalog_products,public.catalog_inquiries from anon,authenticated;
grant select on public.catalog_categories,public.catalog_products to anon,authenticated;
grant select on public.business_members,public.catalog_inquiries to authenticated;
create function public.load_business_snapshot() returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.is_business_admin() then raise exception 'business_access_denied' using errcode='42501'; end if;
 select jsonb_build_object('data',data,'revision',revision,'updated_at',updated_at) into result from public.business_snapshots where id=true;
 return result;
end; $$;
create function public.save_business_snapshot(payload jsonb,expected_revision bigint) returns bigint language plpgsql security definer set search_path='' as $$
declare current_revision bigint; new_revision bigint; safe_payload jsonb; clean_users jsonb;
begin
 if not public.is_business_admin() then raise exception 'business_access_denied' using errcode='42501'; end if;
 if jsonb_typeof(payload) is distinct from 'object' or jsonb_typeof(payload->'productos') is distinct from 'array' or jsonb_typeof(payload->'usuarios') is distinct from 'array' then
  raise exception 'invalid_snapshot' using errcode='22023';
 end if;
 if octet_length(payload::text)>10000000 then raise exception 'snapshot_too_large' using errcode='22023'; end if;
 select coalesce(jsonb_agg(u-'clave'-'password'-'email_password'),'[]'::jsonb) into clean_users from jsonb_array_elements(payload->'usuarios') u;
 safe_payload=jsonb_set(payload-'sesion'-'ui','{usuarios}',clean_users);
 perform pg_advisory_xact_lock(17052026);
 select revision into current_revision from public.business_snapshots where id=true;
 if expected_revision is distinct from coalesce(current_revision,0) then raise exception 'revision_conflict' using errcode='40001'; end if;
 new_revision=coalesce(current_revision,0)+1;
 insert into public.business_snapshots(id,data,revision,updated_by) values(true,safe_payload,new_revision,auth.uid())
 on conflict(id) do update set data=excluded.data,revision=excluded.revision,updated_by=excluded.updated_by,updated_at=now();
 return new_revision;
end; $$;
create function public.submit_catalog_inquiry(payload jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare inquiry_id uuid; name_value text; phone_value text; message_value text; source_value text;
begin
 if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>16000 then raise exception 'invalid_inquiry' using errcode='22023'; end if;
 name_value=btrim(coalesce(payload->>'nombre','')); phone_value=btrim(coalesce(payload->>'telefono','')); message_value=btrim(coalesce(payload->>'mensaje','')); source_value=payload->>'origen';
 if char_length(name_value) not between 1 and 160 or char_length(phone_value)>80 or char_length(message_value)>8000 or char_length(coalesce(payload->>'email',''))>254 or char_length(coalesce(payload->>'cantidad',''))>160 or char_length(coalesce(payload->>'producto_codigo',''))>80 or source_value is null or source_value not in ('contacto','producto','calculadora') then
  raise exception 'Completá los datos de la consulta correctamente.' using errcode='22023';
 end if;
 -- Prevent accidental double submissions without exposing existing inquiries.
 perform pg_advisory_xact_lock(hashtext(name_value||phone_value));
 if exists(select 1 from public.catalog_inquiries where nombre=name_value and telefono=phone_value and created_at>now()-interval '30 seconds') then
  raise exception 'Esperá unos segundos antes de enviar otra consulta.' using errcode='22023';
 end if;
 insert into public.catalog_inquiries(nombre,telefono,email,mensaje,producto_codigo,cantidad,origen)
 values(name_value,phone_value,coalesce(payload->>'email',''),message_value,nullif(payload->>'producto_codigo',''),coalesce(payload->>'cantidad',''),source_value) returning id into inquiry_id;
 return inquiry_id;
end; $$;
create function public.publish_catalog(categories jsonb,products jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_business_admin() then raise exception 'business_access_denied' using errcode='42501'; end if;
 if jsonb_typeof(categories) is distinct from 'array' or jsonb_typeof(products) is distinct from 'array' then raise exception 'invalid_catalog'; end if;
 perform pg_advisory_xact_lock(17052027);
 insert into public.catalog_categories(id,nombre,icono,orden)
 select c->>'id',c->>'nombre',coalesce(c->>'icono',''),(row_number() over())::integer from jsonb_array_elements(categories) c
 on conflict(id) do update set nombre=excluded.nombre,icono=excluded.icono,orden=excluded.orden;
 update public.catalog_products set visible=false;
 insert into public.catalog_products(codigo,nombre,categoria,presentacion,unidad,descripcion,usos,observaciones,destacado,visible,disponibilidad,tiempo_entrega)
 select p->>'codigo',p->>'nombre',p->>'categoria',coalesce(p->>'presentacion',''),coalesce(p->>'unidad',''),coalesce(p->>'descripcion',''),coalesce(p->>'usos',''),coalesce(p->>'observaciones',''),coalesce((p->>'destacado')::boolean,false),coalesce((p->>'visible')::boolean,true),coalesce(p->>'disponibilidad','stock'),coalesce(p->>'tiempo_entrega','') from jsonb_array_elements(products) p
 on conflict(codigo) do update set nombre=excluded.nombre,categoria=excluded.categoria,presentacion=excluded.presentacion,unidad=excluded.unidad,descripcion=excluded.descripcion,usos=excluded.usos,observaciones=excluded.observaciones,destacado=excluded.destacado,visible=excluded.visible,disponibilidad=excluded.disponibilidad,tiempo_entrega=excluded.tiempo_entrega,updated_at=now();
end; $$;
revoke all on function public.load_business_snapshot(),public.save_business_snapshot(jsonb,bigint),public.publish_catalog(jsonb,jsonb),public.submit_catalog_inquiry(jsonb) from public;
grant execute on function public.load_business_snapshot(),public.save_business_snapshot(jsonb,bigint),public.publish_catalog(jsonb,jsonb) to authenticated;
grant execute on function public.submit_catalog_inquiry(jsonb) to anon,authenticated;
