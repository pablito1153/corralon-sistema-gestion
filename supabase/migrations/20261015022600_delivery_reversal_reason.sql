-- Leaving Delivered must carry a new, attributable reason in the delivery history.
-- Preserve recorded reversals on subsequent updates.
create or replace function business_internal.require_delivery_reversal_reason()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 prior jsonb=case when jsonb_typeof(old.historial)='array' then old.historial else '[]'::jsonb end;
 reverting boolean=old.estado='entregado' and new.estado is distinct from old.estado;
 protected boolean; n integer; entry jsonb; reason text; prefix jsonb;
begin
 protected=prior @> '[{"estadoAnterior":"entregado"}]'::jsonb;
 if not reverting and not protected then return new;end if;
 if jsonb_typeof(new.historial) is distinct from 'array' then
  raise exception 'El historial de la entrega debe conservar el motivo del retroceso.' using errcode='22023';
 end if;
 n=jsonb_array_length(new.historial);
 select coalesce(jsonb_agg(value order by ord),'[]'::jsonb) into prefix
 from jsonb_array_elements(new.historial) with ordinality h(value,ord) where ord<=jsonb_array_length(prior);
 if prefix is distinct from prior then
  raise exception 'No se puede borrar ni modificar el historial de un retroceso de entrega.' using errcode='22023';
 end if;
 if reverting then
  if new.estado is null or not new.estado=any(array['pendiente','en_preparacion','listo_despacho','en_reparto']) then
   raise exception 'Estado de entrega inválido.' using errcode='22023';
  end if;
  if n<=jsonb_array_length(prior) then
   raise exception 'Para volver atrás desde Entregado, registrá el motivo en el historial.' using errcode='22023';
  end if;
  entry=new.historial->(n-1);reason=btrim(coalesce(entry->>'motivo',''));
  if regexp_replace(reason,'[[:space:]'||chr(160)||chr(8203)||']','','g')='' or char_length(reason)>1000
   or entry->>'estadoAnterior' is distinct from 'entregado' or entry->>'estado' is distinct from new.estado then
   raise exception 'Explicá por qué se vuelve atrás desde Entregado (hasta 1.000 caracteres).' using errcode='22023';
  end if;
  if (select auth.uid()) is not null and entry->>'usuarioId' is distinct from (select auth.uid())::text then
   raise exception 'El retroceso debe identificar al usuario que lo registra.' using errcode='42501';
  end if;
  if nullif(btrim(entry->>'usuario'),'') is null or nullif(btrim(entry->>'fecha'),'') is null or nullif(btrim(entry->>'hora'),'') is null then
   raise exception 'El retroceso debe guardar usuario, fecha y hora.' using errcode='22023';
  end if;
 end if;
 return new;
end $$;
revoke all on function business_internal.require_delivery_reversal_reason() from public,anon,authenticated;
create trigger require_delivery_reversal_reason before update on public.entregas
for each row execute function business_internal.require_delivery_reversal_reason();
