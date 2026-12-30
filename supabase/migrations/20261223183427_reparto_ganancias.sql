-- 23/12/2026 · Reparto de ganancias entre socios.
-- La cuenta (qué parte de la ganancia entró con cada cobro) la hace el sistema con los datos del Dueño: packages/shared/src/profit-sharing.ts.
-- Acá se guardan socios, retiros, gastos pagados fuera de la caja y los meses cerrados. No forman parte de la carga general del negocio:
-- se leen y se escriben solo por profit_sharing_load / profit_sharing_save. El Dueño ve todo; un socio, únicamente lo suyo.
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

create table public.socios(
 id text primary key check(length(id) between 1 and 80),
 nombre text not null check(length(trim(nombre)) between 1 and 160),
 perfil_id uuid unique references public.perfiles(id) on delete set null,
 porcentaje numeric not null check(porcentaje between 0 and 100),
 activo boolean not null default true,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table public.socios_gastos(
 id text primary key check(length(id) between 1 and 80),
 fecha date not null,monto numeric not null check(monto>0),
 detalle text not null check(length(trim(detalle)) between 1 and 300),
 anulado boolean not null default false,
 created_at timestamptz not null default now(),created_by uuid default auth.uid());
create table public.socios_retiros(
 id text primary key check(length(id) between 1 and 80),
 socio_id text not null references public.socios(id),
 fecha date not null,monto numeric not null check(monto>0),
 detalle text not null default '' check(length(detalle)<=300),
 manual_id text references public.movimientos_manuales(id),
 anulado boolean not null default false,
 created_at timestamptz not null default now(),created_by uuid default auth.uid());
create unique index socios_retiros_manual on public.socios_retiros(manual_id) where manual_id is not null and not anulado;
create index socios_retiros_socio on public.socios_retiros(socio_id);
create table public.socios_repartos(
 periodo text primary key check(periodo~'^\d{4}-(0[1-9]|1[0-2])$'),
 distribuible numeric not null check(distribuible>=0),
 partes jsonb not null,resumen jsonb not null,
 cerrado_en timestamptz not null default now(),cerrado_por uuid default auth.uid());
alter table public.socios enable row level security;
alter table public.socios_gastos enable row level security;
alter table public.socios_retiros enable row level security;
alter table public.socios_repartos enable row level security;
revoke all on public.socios,public.socios_gastos,public.socios_retiros,public.socios_repartos from public,anon,authenticated;

-- El rastro del reparto lo ve solo el Dueño (el Administrador general también lee la auditoría).
select pg_temp.patch_function('public.business_audit_read_allowed(text,jsonb,jsonb)',array[
 $a$ if model_table='perfiles' then$a$,
 $b$ if model_table in('socios','socios_gastos','socios_retiros','socios_repartos') then return exists(select 1 from public.perfiles where id=(select auth.uid()) and activo and rol_id='dueno');end if;
 if model_table='perfiles' then$b$]);

-- Rol para el socio que no trabaja en el sistema: no tiene ningún otro acceso.
insert into public.roles(id,nombre,sistema,descripcion,modulos,acciones)
values('socio','Socio',true,'Consulta exclusivamente su parte en el reparto de ganancias.',array['reparto'],array[]::text[]);
select pg_temp.patch_function('public.business_can(text)',array[
 $a$case when p.rol_id='chofer' then requested='module:transporte'$a$,
 $b$case when p.rol_id='chofer' then requested='module:transporte' when p.rol_id='socio' then requested='module:reparto'$b$]);
select pg_temp.patch_function('business_internal.sync_delta(bigint)',array[$a$rol_id='chofer'$a$,$b$rol_id in('chofer','socio')$b$]);
select pg_temp.patch_function('public.get_business_identity()',array[
 $a$'businessConfigured',$a$,$b$'partner',exists(select 1 from public.socios where perfil_id=profile.id),'businessConfigured',$b$]);

create or replace function business_internal.partner_business_data() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me public.perfiles;output jsonb;ver bigint;stamp timestamptz;
begin
 select * into me from public.perfiles where id=(select auth.uid()) and activo and rol_id='socio';
 if me.id is null then raise exception 'Acceso exclusivo para socios.' using errcode='42501';end if;
 select coalesce(jsonb_object_agg(table_name,'[]'::jsonb),'{}') into output from business_internal.models;
 output=output||jsonb_build_object(
  'roles',jsonb_build_array(jsonb_build_object('id','socio','nombre','Socio','sistema',true,'modulos',jsonb_build_array('reparto'),'acciones','[]'::jsonb)),
  'sucursales',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'nombre',s.nombre,'activa',s.activa)),'[]') from public.sucursales s where s.activa and public.business_branch_allowed(s.id)),
  'configuracion_empresa',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'empresa',c.empresa,'telefono',c.telefono,'transporte','{}'::jsonb,'puestos','[]'::jsonb,'metadata',jsonb_build_object('logo',c.metadata->'logo'))),'[]') from public.configuracion_empresa c));
 select revision,updated_at into ver,stamp from public.business_revision where id;
 return jsonb_build_object('tables',output,'profiles',jsonb_build_array(jsonb_build_object('id',me.id,'nombre',me.nombre,'email',me.email,'rol_id','socio','todas_sucursales',me.todas_sucursales,'activo',true,
  'sucursales',(select coalesce(jsonb_agg(sucursal_id),'[]') from public.usuario_sucursales where usuario_id=me.id))),'sequences','{}'::jsonb,'revision',ver,'updated_at',stamp);
end $$;
select pg_temp.patch_function('public.load_business_data()',array[
 $a$then return business_internal.driver_business_data();end if;$a$,
 $b$then return business_internal.driver_business_data();end if;
 if exists(select 1 from public.perfiles where id=(select auth.uid()) and rol_id='socio') then return business_internal.partner_business_data();end if;$b$]);

create or replace function business_internal.is_owner() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.perfiles where id=(select auth.uid()) and activo and rol_id='dueno');
$$;

create or replace function public.profit_sharing_load() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare me public.socios;
begin
 perform public.get_business_identity();
 if business_internal.is_owner() then
  return jsonb_build_object('dueno',true,
   'socios',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'nombre',s.nombre,'perfilId',s.perfil_id,'porcentaje',s.porcentaje,'activo',s.activo) order by s.created_at,s.id),'[]') from public.socios s),
   'gastos',(select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'fecha',g.fecha,'monto',g.monto,'detalle',g.detalle,'anulado',g.anulado) order by g.fecha,g.created_at),'[]') from public.socios_gastos g),
   'retiros',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'socioId',r.socio_id,'fecha',r.fecha,'monto',r.monto,'detalle',r.detalle,'manualId',r.manual_id,'anulado',r.anulado) order by r.fecha,r.created_at),'[]') from public.socios_retiros r),
   'meses',(select coalesce(jsonb_agg(jsonb_build_object('periodo',m.periodo,'distribuible',m.distribuible,'partes',m.partes,'resumen',m.resumen,'cerradoEn',m.cerrado_en,'cerradoPor',(select nombre from public.perfiles where id=m.cerrado_por)) order by m.periodo),'[]') from public.socios_repartos m));
 end if;
 select * into me from public.socios where perfil_id=(select auth.uid());
 if me.id is null then raise exception 'Tu usuario no está vinculado a un socio.' using errcode='42501';end if;
 return jsonb_build_object('dueno',false,'nombre',me.nombre,'porcentaje',me.porcentaje,'activo',me.activo,
  'meses',(select coalesce(jsonb_agg(jsonb_build_object('periodo',m.periodo,'distribuible',m.distribuible,'porcentaje',(p->>'porcentaje')::numeric,'monto',(p->>'monto')::numeric) order by m.periodo),'[]')
    from public.socios_repartos m cross join lateral jsonb_array_elements(m.partes) p where p->>'socioId'=me.id),
  'retiros',(select coalesce(jsonb_agg(jsonb_build_object('fecha',r.fecha,'monto',r.monto,'detalle',r.detalle) order by r.fecha,r.created_at),'[]') from public.socios_retiros r
    where r.socio_id=me.id and not r.anulado and not exists(select 1 from public.movimientos_manuales x where x.metadata->>'reversoDe'=r.manual_id)));
end $$;

create or replace function public.profit_sharing_save(action text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare k text=payload->>'id';before_row jsonb;after_row jsonb;tab text;m public.movimientos_manuales;last_month public.socios_repartos;r jsonb;res numeric;dist numeric;per text;motivo text;
begin
 if not business_internal.is_owner() then raise exception 'Solo el Dueño maneja el reparto de ganancias.' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtext('peuser.reparto'));
 if action='socio.guardar' then
  tab='socios';select to_jsonb(s) into before_row from public.socios s where id=k;
  if nullif(payload->>'perfilId','') is not null then
   if not exists(select 1 from public.perfiles where id=(payload->>'perfilId')::uuid) then raise exception 'El usuario elegido no existe.' using errcode='22023';end if;
   if exists(select 1 from public.socios where perfil_id=(payload->>'perfilId')::uuid and id<>k) then raise exception 'Ese usuario ya es de otro socio.' using errcode='23505';end if;
  end if;
  insert into public.socios(id,nombre,perfil_id,porcentaje,activo)
   values(k,trim(payload->>'nombre'),nullif(payload->>'perfilId','')::uuid,(payload->>'porcentaje')::numeric,coalesce((payload->>'activo')::boolean,true))
   on conflict(id) do update set nombre=excluded.nombre,perfil_id=excluded.perfil_id,porcentaje=excluded.porcentaje,activo=excluded.activo,updated_at=now();
  if (select coalesce(sum(porcentaje),0) from public.socios where activo)>100 then raise exception 'Los porcentajes de los socios no pueden pasar de 100%%.' using errcode='22023';end if;
  select to_jsonb(s) into after_row from public.socios s where id=k;
 elsif action='gasto.guardar' then
  tab='socios_gastos';
  if (payload->>'fecha')::date>(now() at time zone 'America/Argentina/Buenos_Aires')::date then raise exception 'La fecha no puede ser futura.' using errcode='22023';end if;
  insert into public.socios_gastos(id,fecha,monto,detalle) values(k,(payload->>'fecha')::date,round((payload->>'monto')::numeric,2),trim(payload->>'detalle')) on conflict(id) do nothing;
  select to_jsonb(g) into after_row from public.socios_gastos g where id=k;
 elsif action='retiro.guardar' then
  tab='socios_retiros';
  if not exists(select 1 from public.socios where id=payload->>'socioId') then raise exception 'Elegí un socio.' using errcode='22023';end if;
  if nullif(payload->>'manualId','') is not null then
   -- Retiro que salió de la caja: fecha e importe son los del movimiento, no los que mande la pantalla.
   select * into m from public.movimientos_manuales where id=payload->>'manualId';
   if m.id is null or m.tipo<>'egreso' or m.categoria is distinct from 'Retiro del dueño' or m.metadata ? 'reversoDe' or exists(select 1 from public.movimientos_manuales x where x.metadata->>'reversoDe'=m.id) then raise exception 'Ese movimiento de caja no es un retiro vigente.' using errcode='22023';end if;
   if exists(select 1 from public.socios_retiros where manual_id=m.id and not anulado and id<>k) then raise exception 'Ese retiro ya está anotado a nombre de un socio.' using errcode='23505';end if;
   insert into public.socios_retiros(id,socio_id,fecha,monto,detalle,manual_id) values(k,payload->>'socioId',m.fecha,m.monto,left(coalesce(m.descripcion,''),300),m.id) on conflict(id) do nothing;
  else
   if (payload->>'fecha')::date>(now() at time zone 'America/Argentina/Buenos_Aires')::date then raise exception 'La fecha no puede ser futura.' using errcode='22023';end if;
   insert into public.socios_retiros(id,socio_id,fecha,monto,detalle) values(k,payload->>'socioId',(payload->>'fecha')::date,round((payload->>'monto')::numeric,2),trim(coalesce(payload->>'detalle',''))) on conflict(id) do nothing;
  end if;
  select to_jsonb(x) into after_row from public.socios_retiros x where id=k;
 elsif action in('gasto.anular','retiro.anular') then
  tab=case action when 'gasto.anular' then 'socios_gastos' else 'socios_retiros' end;
  execute format('select to_jsonb(t) from public.%I t where id=$1',tab) into before_row using k;
  if before_row is null then raise exception 'El registro no existe.' using errcode='22023';end if;
  execute format('update public.%I set anulado=true where id=$1',tab) using k;
  after_row=before_row||'{"anulado":true}'::jsonb;
 elsif action='mes.cerrar' then
  tab='socios_repartos';per=payload->>'periodo';k=per;r=payload->'resumen';
  if per is null or per!~'^\d{4}-(0[1-9]|1[0-2])$' or per>=to_char(now() at time zone 'America/Argentina/Buenos_Aires','YYYY-MM') then raise exception 'Solo se cierra un mes que ya terminó.' using errcode='22023';end if;
  select * into last_month from public.socios_repartos order by periodo desc limit 1;
  if last_month.periodo is not null and per<>to_char(to_date(last_month.periodo,'YYYY-MM')+interval '1 month','YYYY-MM') then raise exception 'Los meses se cierran en orden.' using errcode='PT409';end if;
  if (payload->>'revision')::bigint is distinct from (select revision from public.business_revision where id) then raise exception 'Hubo movimientos nuevos mientras revisabas. Volvé a mirar la cuenta y cerrá.' using errcode='PT409';end if;
  res=(r->>'resultado')::numeric;dist=(payload->>'distribuible')::numeric;
  if res is null or dist is null or not r ?& array['ganancia','comisiones','gastos','sueldos','gastosFuera','propio','ajustes','arrastre']
   or abs((r->>'ganancia')::numeric-(r->>'comisiones')::numeric-(r->>'gastos')::numeric-(r->>'sueldos')::numeric-(r->>'gastosFuera')::numeric-(r->>'propio')::numeric)>0.02
   or abs((r->>'propio')::numeric+(r->>'ajustes')::numeric+(r->>'arrastre')::numeric-res)>0.02
   or (r->>'arrastre')::numeric is distinct from (case when last_month.periodo is null then (r->>'arrastre')::numeric else least(0,(last_month.resumen->>'resultado')::numeric) end)
   or (r->>'arrastre')::numeric>0 or dist<>greatest(0,res) or coalesce(jsonb_typeof(r->'congelado'),'')<>'object' then raise exception 'La cuenta del mes no cierra. Recargá la página.' using errcode='22023';end if;
  if jsonb_typeof(payload->'partes')<>'array' or (select count(*) from public.socios where activo and porcentaje>0)<>jsonb_array_length(payload->'partes')
   or exists(select 1 from public.socios s where s.activo and s.porcentaje>0 and not exists(select 1 from jsonb_array_elements(payload->'partes') p where p->>'socioId'=s.id and (p->>'porcentaje')::numeric=s.porcentaje and abs((p->>'monto')::numeric-dist*s.porcentaje/100)<=0.011)) then
   raise exception 'Cambiaron los socios o sus porcentajes. Recargá la página.' using errcode='PT409';end if;
  if jsonb_array_length(payload->'partes')=0 then raise exception 'Cargá al menos un socio antes de cerrar el mes.' using errcode='22023';end if;
  insert into public.socios_repartos(periodo,distribuible,partes,resumen) values(per,dist,payload->'partes',r);
  after_row=jsonb_build_object('periodo',per,'distribuible',dist,'partes',payload->'partes','resumen',r-'congelado');
 elsif action='mes.reabrir' then
  tab='socios_repartos';per=payload->>'periodo';k=per;motivo=trim(coalesce(payload->>'motivo',''));
  if length(motivo) not between 3 and 500 then raise exception 'Explicá por qué lo reabrís.' using errcode='22023';end if;
  select * into last_month from public.socios_repartos order by periodo desc limit 1;
  if last_month.periodo is distinct from per then raise exception 'Solo se puede reabrir el último mes cerrado.' using errcode='22023';end if;
  before_row=to_jsonb(last_month)#-'{resumen,congelado}';after_row=jsonb_build_object('motivo',motivo);
  delete from public.socios_repartos where periodo=per;
 else raise exception 'Acción desconocida.' using errcode='22023';
 end if;
 insert into public.auditoria(tabla,registro,operacion,usuario_id,antes,despues,accion)
  values(tab,k,case when action='mes.reabrir' then 'DELETE' when before_row is null then 'INSERT' else 'UPDATE' end,(select auth.uid()),before_row,after_row,'reparto.'||action);
 return public.profit_sharing_load();
end $$;
revoke all on function public.profit_sharing_load(),public.profit_sharing_save(text,jsonb) from public,anon;
grant execute on function public.profit_sharing_load(),public.profit_sharing_save(text,jsonb) to authenticated;
revoke all on all functions in schema business_internal from public,anon,authenticated;
