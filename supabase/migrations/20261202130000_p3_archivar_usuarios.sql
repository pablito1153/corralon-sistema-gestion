-- P3 · R5 · Archivado (y reactivación) de usuarios sin perder historial. Operación de servidor: solo el Dueño y el
-- Administrador general; nunca a uno mismo ni al Dueño; un Administrador general no archiva a otro. Al archivar:
-- perfil inactivo, inicio de sesión bloqueado en Auth, sesiones vigentes eliminadas. Ventas, cierres, movimientos y
-- auditorías no se tocan. Toda acción queda auditada con motivo. Aditiva y reversible.
create or replace function public.business_archive_user(target uuid, reason text, archive boolean default true) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor record;tgt record;r text=btrim(coalesce(reason,''));actor_all boolean;
begin
 select id,rol_id,nombre,todas_sucursales into actor from public.perfiles where id=auth.uid() and activo;
 if actor.id is null or actor.rol_id not in('dueno','admin_general') or not public.business_can('gestionarUsuarios') then raise exception 'Solo el Dueño o el Administrador general archivan usuarios.' using errcode='42501';end if;
 if target=actor.id then raise exception 'No podés archivar tu propio usuario.' using errcode='42501';end if;
 select id,rol_id,nombre,activo,todas_sucursales into tgt from public.perfiles where id=target for update;
 if tgt.id is null then raise exception 'El usuario no existe.' using errcode='22023';end if;
 if tgt.rol_id='dueno' or (tgt.rol_id='admin_general' and actor.rol_id<>'dueno') then raise exception 'No tenés alcance para archivar a este usuario.' using errcode='42501';end if;
 -- Alcance por sucursal: quien administra solo algunas sucursales no archiva cuentas con acceso a otras (mismo criterio que la función de usuarios).
 actor_all=coalesce(actor.todas_sucursales,false);
 if not actor_all and (coalesce(tgt.todas_sucursales,false) or exists(select 1 from public.usuario_sucursales us where us.usuario_id=target and us.sucursal_id not in(select sucursal_id from public.usuario_sucursales where usuario_id=actor.id))) then
  raise exception 'No tenés alcance sobre las sucursales de este usuario.' using errcode='42501';
 end if;
 if length(r)<10 then raise exception 'Escribí el motivo (mínimo 10 caracteres).' using errcode='22023';end if;
 if length(r)>500 then raise exception 'El motivo es demasiado largo.' using errcode='22023';end if;
 if archive then
  update public.perfiles set activo=false where id=target;
  update auth.users set banned_until=now()+interval '876000 hours' where id=target; -- 100 años, igual que la función de usuarios (evita depender de cómo Auth lee 'infinity')
  delete from auth.sessions where user_id=target;
 else
  update public.perfiles set activo=true where id=target;
  update auth.users set banned_until=null where id=target;
 end if;
 insert into public.auditoria(tabla,registro,operacion,usuario_id,antes,despues,accion)
  values('perfiles',target::text,'UPDATE',actor.id,jsonb_build_object('activo',tgt.activo),jsonb_build_object('activo',not archive,'motivo',r),case when archive then 'usuario.archivar' else 'usuario.reactivar' end);
 return jsonb_build_object('userId',target,'archivado',archive);
end $$;
revoke all on function public.business_archive_user(uuid,text,boolean) from public,anon;
grant execute on function public.business_archive_user(uuid,text,boolean) to authenticated;
