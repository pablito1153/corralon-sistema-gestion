-- 23/12/2026 · Avisos que el Dueño escribe a los empleados (notificaciones con metadata.tipo = 'aviso_dueno').
-- Solo el Dueño los crea y los quita; cada persona recibe los que son para todos o para ella y solo puede marcar su propia lectura.
create or replace function pg_temp.patch_function(signature text,replacements text[]) returns void language plpgsql as $$
declare d text=pg_get_functiondef(signature::regprocedure);i int;
begin
 for i in 1..array_length(replacements,1) by 2 loop
  if position(replacements[i] in d)=0 then raise exception 'Patrón no encontrado en %: %',signature,replacements[i];end if;
  if (length(d)-length(replace(d,replacements[i],'')))<>length(replacements[i]) then raise exception 'Patrón ambiguo en %: %',signature,replacements[i];end if;
  d=replace(d,replacements[i],replacements[i+1]);
 end loop;
 execute d;
end $$;

create or replace function business_internal.notice_visible(notice jsonb) returns boolean
language sql stable security definer set search_path='' as $$
 select notice->'metadata'->>'tipo' is distinct from 'aviso_dueno'
  or jsonb_typeof(notice->'metadata'->'para') is distinct from 'array'
  or notice->'metadata'->'para' ? (select auth.uid())::text
  or exists(select 1 from public.perfiles where id=(select auth.uid()) and activo and rol_id in('dueno','dueno_lectura'));
$$;
revoke all on function business_internal.notice_visible(jsonb) from public,anon,authenticated;

select pg_temp.patch_function('business_internal.scope_sql(jsonb,text,integer,text,boolean,boolean,text[],boolean,boolean)',array[
 $a$ if model->>'scope' is not null then$a$,
 $b$ if tbl='notificaciones' then parts=parts||format('business_internal.notice_visible(%s)',j);end if;
 if model->>'scope' is not null then$b$]);
select pg_temp.patch_function('business_internal.row_in_scope(jsonb,jsonb)',array[
 $a$ if model->>'scope' is not null then$a$,
 $b$ if model->>'table'='notificaciones' and not business_internal.notice_visible(row_value) then return false;end if;
 if model->>'scope' is not null then$b$]);

select pg_temp.patch_function('business_internal.guard_critical_record(text,text,jsonb,jsonb)',array[
 $a$ if model_table='notificaciones' and old_row is not null then$a$,
 $b$ if model_table='notificaciones' and 'aviso_dueno' in(coalesce(new_row->'metadata'->>'tipo',''),coalesce(old_row->'metadata'->>'tipo','')) then
  if verb='DELETE' or old_row is null then
   if not business_internal.is_owner() then raise exception 'Solo el Dueño escribe o quita avisos a los empleados.' using errcode='42501';end if;
  end if;
  if old_row is null then
   if length(btrim(coalesce(new_row->>'texto',''))) not between 1 and 500 then raise exception 'El aviso tiene que tener entre 1 y 500 caracteres.' using errcode='22023';end if;
   new_row=new_row||jsonb_build_object('leido_por','[]'::jsonb,'metadata',(new_row->'metadata')||jsonb_build_object('autor',actor,'autorId',auth.uid()));
  elsif verb<>'DELETE' and ((v-'leido_por') is distinct from (o-'leido_por') or not coalesce((old_row->'leido_por')<@(new_row->'leido_por'),false)
   or exists(select 1 from jsonb_array_elements_text(coalesce(new_row->'leido_por','[]')) u where u<>auth.uid()::text and not coalesce(old_row->'leido_por','[]')?u)) then
   raise exception 'Solo podés marcar tu propia lectura del aviso.' using errcode='42501';
  end if;
 end if;
 -- Quitar un aviso propio ya se autorizó arriba: la regla de «solo cambia la lectura» es para los que se modifican.
 if model_table='notificaciones' and old_row is not null and not(verb='DELETE' and coalesce(old_row->'metadata'->>'tipo','')='aviso_dueno') then$b$]);

-- El chofer entra solo a Transporte y recibe sus datos por separado: también le llegan los avisos y puede marcarlos leídos.
select pg_temp.patch_function('business_internal.driver_business_data()',array[
 $a$ 'empleados',(select$a$,
 $b$ 'notificaciones',(select coalesce(jsonb_agg(to_jsonb(n) order by n.created_at),'[]') from public.notificaciones n where n.metadata->>'tipo'='aviso_dueno' and business_internal.notice_visible(to_jsonb(n))),
 'empleados',(select$b$]);
update business_internal.models set definition=jsonb_set(definition,'{write}',(definition->'write')||'["module:transporte"]'::jsonb) where table_name='notificaciones' and not definition->'write' ? 'module:transporte';
