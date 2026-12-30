-- P1 · R19 · Archivado de zonas de entrega (opción A aprobada): una zona archivada deja de ofrecerse en operaciones
-- nuevas pero conserva sus clientes, entregas y relaciones históricas. No borra ni reasigna nada. Aditiva y reversible.
alter table public.zonas_entrega add column if not exists activa boolean not null default true;

create or replace function business_internal.zona_activa_check() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.zona_id is null then return new;end if;
 if tg_op='UPDATE' and new.zona_id is not distinct from old.zona_id then return new;end if; -- lo ya asignado no se toca
 if exists(select 1 from public.zonas_entrega z where z.id=new.zona_id and not z.activa) then
  raise exception 'La zona está archivada y no se puede asignar a operaciones nuevas.' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function business_internal.zona_activa_check() from public,anon,authenticated;
drop trigger if exists zona_activa_check on public.clientes;
create trigger zona_activa_check before insert or update of zona_id on public.clientes for each row execute function business_internal.zona_activa_check();
drop trigger if exists zona_activa_check on public.entregas;
create trigger zona_activa_check before insert or update of zona_id on public.entregas for each row execute function business_internal.zona_activa_check();
drop trigger if exists zona_activa_check on public.obras;
create trigger zona_activa_check before insert or update of zona_id on public.obras for each row execute function business_internal.zona_activa_check();
drop trigger if exists zona_activa_check on public.hojas_reparto;
create trigger zona_activa_check before insert or update of zona_id on public.hojas_reparto for each row execute function business_internal.zona_activa_check();

-- El registro de modelos del servidor decide qué columnas viajan al cliente y cuáles acepta al guardar.
update business_internal.models set definition=jsonb_set(definition,'{columns,activa}','{"type":"boolean","column":"activa"}'::jsonb)
 where table_name='zonas_entrega' and not (definition->'columns') ? 'activa';
