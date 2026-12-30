-- Diagnóstico: cada revision_conflict deja en el log de Postgres quién lo provocó y con qué envío,
-- para poder ubicar a un cliente que reintenta en bucle. La función se comporta igual que antes.
create or replace function public.commit_business_operation(operation text,changes jsonb,expected_revision bigint,request_id uuid,operation_context jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $function$
declare response_value jsonb;receipt business_internal.mutation_receipts;fingerprint text;old_operation text;old_request text;old_context text;
begin
 perform business_internal.authorize_operation(operation);
 if request_id is null or jsonb_typeof(changes) is distinct from 'object' or jsonb_typeof(operation_context) is distinct from 'object' or octet_length(changes::text)>5000000 or octet_length(operation_context::text)>20000 then raise exception 'Solicitud inválida.' using errcode='22023';end if;
 fingerprint=encode(sha256(convert_to(operation||changes::text||operation_context::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(17052028);
 select * into receipt from business_internal.mutation_receipts r where r.request_id=commit_business_operation.request_id;
 if found then
  if receipt.user_id is distinct from auth.uid() or receipt.operation is distinct from operation or receipt.request_hash is distinct from fingerprint then raise exception 'El identificador pertenece a otra solicitud.' using errcode='42501';end if;
  return receipt.response||jsonb_build_object('snapshot',public.load_business_data());
 end if;
 old_operation=current_setting('peuser.operation',true);old_request=current_setting('peuser.request_id',true);old_context=current_setting('peuser.operation_context',true);
 perform set_config('peuser.operation',operation,true);perform set_config('peuser.request_id',request_id::text,true);perform set_config('peuser.operation_context',operation_context::text,true);
 response_value=business_internal.apply_business_changes(changes,expected_revision,request_id);
 perform business_internal.validate_business_operation(operation,changes,operation_context);
 response_value=response_value||jsonb_build_object('operation',operation,'security_version',2);
 update business_internal.mutation_receipts r set response=response_value,operation=commit_business_operation.operation,request_hash=fingerprint where r.request_id=commit_business_operation.request_id;
 perform set_config('peuser.operation',coalesce(old_operation,''),true);perform set_config('peuser.request_id',coalesce(old_request,''),true);perform set_config('peuser.operation_context',coalesce(old_context,''),true);
 return response_value||jsonb_build_object('snapshot',public.load_business_data());
exception when sqlstate '40001' then
 raise log 'peuser_conflict uid=% op=% expected_rev=% tables=% bytes=% request=%',auth.uid(),operation,expected_revision,(select string_agg(k,',') from jsonb_object_keys(changes) k),octet_length(changes::text),request_id;
 raise;
end $function$;
