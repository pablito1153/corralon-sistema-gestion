-- El flete que se le cobra al cliente (entrega.costoEnvio) no es un costo interno:
-- ocultarlo a los roles sin verCostos hacía que Caja devolviera la venta con envío 0
-- y el cobro se rechazara con "Cobrar no permite cambiar el ticket original".
create or replace function business_internal.redact_costs(value jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare result jsonb;entry record;
begin
 if jsonb_typeof(value)='array' then select coalesce(jsonb_agg(business_internal.redact_costs(v)),'[]') into result from jsonb_array_elements(value) v;return result;end if;
 if jsonb_typeof(value)<>'object' then return value;end if;
 result='{}';for entry in select * from jsonb_each(value) loop result=result||jsonb_build_object(entry.key,case when entry.key ~* '(costo|ganancia|margen)' and entry.key !~* '^costo_?envio$' and jsonb_typeof(entry.value)='number' then '0'::jsonb else business_internal.redact_costs(entry.value) end);end loop;return result;
end; $$;
revoke all on function business_internal.redact_costs(jsonb) from public,anon,authenticated;
