-- Supabase applies explicit default EXECUTE grants in addition to PUBLIC.
revoke all on function public.is_business_admin(),public.load_business_snapshot(),public.save_business_snapshot(jsonb,bigint),public.publish_catalog(jsonb,jsonb),public.submit_catalog_inquiry(jsonb) from public,anon,authenticated;
alter function public.is_business_admin() security invoker;
grant execute on function public.is_business_admin(),public.load_business_snapshot(),public.save_business_snapshot(jsonb,bigint),public.publish_catalog(jsonb,jsonb) to authenticated;
grant execute on function public.submit_catalog_inquiry(jsonb) to anon,authenticated;
create policy snapshots_rpc_only on public.business_snapshots for all to authenticated using (false) with check (false);
