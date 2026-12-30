-- Pending application: the MCP connection requires approval in this session.
-- Authorize only the email explicitly chosen by the project owner.
create table public.business_owner_invites (
 email text primary key check(email=lower(email)),
 consumed_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
alter table public.business_owner_invites enable row level security;
revoke all on public.business_owner_invites from anon,authenticated;
create policy owner_invites_private on public.business_owner_invites for all to anon,authenticated using(false) with check(false);
insert into public.business_owner_invites(email) values('dueno@example.com');
create function public.claim_business_owner_invite() returns trigger language plpgsql security definer set search_path='' as $$
declare invited_email text;
begin
 if new.email_confirmed_at is null then return new; end if;
 select email into invited_email from public.business_owner_invites
 where email=lower(new.email) and (consumed_by is null or consumed_by=new.id) for update;
 if invited_email is null then return new; end if;
 insert into public.business_members(user_id,role) values(new.id,'owner') on conflict(user_id) do update set role='owner';
 update public.business_owner_invites set consumed_by=new.id where email=invited_email;
 return new;
end; $$;
revoke all on function public.claim_business_owner_invite() from public,anon,authenticated;
create trigger activate_invited_business_owner after insert or update of email,email_confirmed_at on auth.users for each row execute function public.claim_business_owner_invite();
-- Also support an account that has already completed email confirmation.
insert into public.business_members(user_id,role)
 select id,'owner' from auth.users where lower(email)='dueno@example.com' and email_confirmed_at is not null
 on conflict(user_id) do update set role='owner';
update public.business_owner_invites i set consumed_by=u.id from auth.users u where lower(u.email)=i.email and u.email_confirmed_at is not null;
