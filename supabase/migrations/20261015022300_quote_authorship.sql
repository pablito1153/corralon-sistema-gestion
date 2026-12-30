-- Keep the original quote author stable for owner performance and conversions.
create function business_internal.preserve_quote_author() returns trigger language plpgsql security definer set search_path='' as $$
declare previous public.presupuestos; author_id uuid; author_name text;
begin
 if tg_op='UPDATE' then previous=old;else select * into previous from public.presupuestos where numero=new.numero;end if;
 author_id=case when previous.numero is not null then previous.created_by else auth.uid() end;
 if previous.numero is not null then author_name=previous.metadata->>'vendedor';end if;
 if author_name is null then select nombre into author_name from public.perfiles where id=author_id;end if;
 new.metadata=coalesce(new.metadata,'{}')-'vendedorId';
 if author_id is not null then new.metadata=new.metadata||jsonb_build_object('vendedorId',author_id);end if;
 if author_name is not null then new.metadata=new.metadata||jsonb_build_object('vendedor',author_name);end if;
 return new;
end; $$;
create trigger preserve_quote_author before insert or update on public.presupuestos for each row execute function business_internal.preserve_quote_author();
do $$
declare count_rows integer;
begin
 update public.presupuestos set metadata=metadata||jsonb_build_object('vendedorId',created_by) where created_by is not null and metadata->>'vendedorId' is distinct from created_by::text;
 get diagnostics count_rows=row_count;
 if count_rows>0 then update public.business_revision set revision=revision+1,updated_at=now() where id;end if;
end; $$;
revoke all on function business_internal.preserve_quote_author() from public,anon,authenticated;
