-- 21/12/2026 · Decisión del cliente (revierte D2, con el riesgo explicado y aceptado): el Dueño puede ver las
-- contraseñas de las cuentas. Se guardan CIFRADAS en Supabase Vault (nunca en texto plano en tablas del negocio)
-- cada vez que se crea una cuenta o se le asigna una contraseña desde Usuarios. Las contraseñas anteriores a este
-- cambio no se pueden recuperar (Auth solo guarda una huella): hay que asignar una nueva para poder verla.
-- Cada consulta queda en la auditoría (usuario.ver_contrasena).

-- Solo la Edge Function manage-business-user (service_role) guarda.
create or replace function public.business_store_user_password(target_user_id uuid,user_password text) returns void
language plpgsql security definer set search_path='' as $$
declare secret_name text='peuser_password_'||target_user_id::text; existing uuid;
begin
 if target_user_id is null or coalesce(length(user_password),0)<6 then raise exception 'Contraseña inválida.' using errcode='22023';end if;
 select id into existing from vault.secrets where name=secret_name;
 if existing is null then perform vault.create_secret(user_password,secret_name,'Contraseña de la cuenta (visible solo para el Dueño)');
 else perform vault.update_secret(existing,user_password);end if;
end $$;
revoke all on function public.business_store_user_password(uuid,text) from public,anon,authenticated;
grant execute on function public.business_store_user_password(uuid,text) to service_role;

-- Solo el Dueño (activo) consulta; queda auditado. Devuelve null si no hay contraseña guardada.
create or replace function public.business_view_user_password(target uuid) returns text
language plpgsql volatile security definer set search_path='' as $$
declare actor record; result text;
begin
 select id,rol_id into actor from public.perfiles where id=auth.uid() and activo;
 if actor.id is null or actor.rol_id<>'dueno' then raise exception 'Solo el Dueño puede ver las contraseñas.' using errcode='42501';end if;
 if not exists(select 1 from public.perfiles where id=target) then raise exception 'El usuario no existe.' using errcode='22023';end if;
 select decrypted_secret into result from vault.decrypted_secrets where name='peuser_password_'||target::text;
 insert into public.auditoria(tabla,registro,operacion,usuario_id,antes,despues,accion)
  values('perfiles',target::text,'UPDATE',actor.id,null,jsonb_build_object('guardada',result is not null),'usuario.ver_contrasena');
 return result;
end $$;
revoke all on function public.business_view_user_password(uuid) from public,anon;
grant execute on function public.business_view_user_password(uuid) to authenticated;
