-- 22/12/2026 · Decisión del cliente: el número de cupón del POSNET TOBA es opcional.
-- Se quita solo esa condición de validate_payment_links (tarjeta, plan e importes siguen siendo obligatorios).
do $migration$
declare src text;args text;
 c_old text:=$p$ or btrim(coalesce(m->>'cupon',''))='' or btrim(coalesce(m->'metadata'->'toba'->>'tarjeta',''))=''$p$;
 c_new text:=$p$ or btrim(coalesce(m->'metadata'->'toba'->>'tarjeta',''))=''$p$;
begin
 select p.prosrc into src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
 src=replace(src,E'\r','');
 if position(c_old in src)>0 then
  src=replace(replace(src,c_old,c_new),'exige tarjeta, plan, número de cupón e importes coherentes','exige tarjeta, plan e importes coherentes');
  select pg_get_function_identity_arguments(p.oid) into args from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='business_internal' and p.proname='validate_payment_links';
  execute format('create or replace function business_internal.validate_payment_links(%s) returns void language plpgsql security definer set search_path to %L as %L',args,'',src);
 elsif position('cupon' in src)>0 and position(c_new in src)=0 then
  raise exception 'validate_payment_links no tiene la forma esperada (cupón TOBA)';
 end if;
end $migration$;
