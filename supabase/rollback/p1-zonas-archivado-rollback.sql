begin;
drop trigger if exists zona_activa_check on public.clientes;
drop trigger if exists zona_activa_check on public.entregas;
drop trigger if exists zona_activa_check on public.obras;
drop trigger if exists zona_activa_check on public.hojas_reparto;
drop function if exists business_internal.zona_activa_check();
alter table public.zonas_entrega drop column if exists activa;
commit;
