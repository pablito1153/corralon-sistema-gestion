-- Internal counters and route associations are accessed only through validated RPCs.
create policy business_revision_private on public.business_revision for all to anon,authenticated using(false) with check(false);
create policy route_associations_private on public.hoja_reparto_entregas for all to anon,authenticated using(false) with check(false);
-- Supabase's event trigger is never a browser-facing API.
revoke all on function public.rls_auto_enable() from public,anon,authenticated;
