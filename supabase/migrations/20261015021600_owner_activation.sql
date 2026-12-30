-- Keep first-owner activation compatible with the relational profile model.
-- A consumed invitation cannot grant privileges again on later Auth updates.
create or replace function public.claim_business_owner_invite() returns trigger language plpgsql security definer set search_path='' as $$
declare invited_email text;
begin
 if new.email_confirmed_at is null then return new;end if;
 update public.business_owner_invites set consumed_by=new.id where email=lower(new.email) and consumed_by is null returning email into invited_email;
 if invited_email is null then return new;end if;
 insert into public.business_members(user_id,role) values(new.id,'owner') on conflict(user_id) do update set role='owner';
 insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values(new.id,coalesce(nullif(new.raw_user_meta_data->>'full_name',''),split_part(new.email,'@',1)),lower(new.email),'dueno',true,true) on conflict(id) do update set rol_id='dueno',todas_sucursales=true,activo=true;
 return new;
end; $$;
revoke all on function public.claim_business_owner_invite() from public,anon,authenticated;

create or replace function business_internal.redact_money(value jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare result jsonb;entry record;
begin
 if jsonb_typeof(value)='array' then select coalesce(jsonb_agg(business_internal.redact_money(v)),'[]') into result from jsonb_array_elements(value) v;return result;end if;
 if jsonb_typeof(value)<>'object' then return value;end if;
 result='{}';for entry in select * from jsonb_each(value) loop
  result=result||jsonb_build_object(entry.key,case
   when entry.key ~* '(costo|precio|monto|total|ganancia|margen|importe|comision|saldo|neto|bruto|tarifa|limite_credito|valor_?dia)' and jsonb_typeof(entry.value)='number' then '0'::jsonb
   when entry.key='overrides' and jsonb_typeof(entry.value)='object' then (select coalesce(jsonb_object_agg(key,0),'{}') from jsonb_each(entry.value))
   else business_internal.redact_money(entry.value) end);
 end loop;return result;
end; $$;
revoke all on all functions in schema business_internal from public,anon,authenticated;
