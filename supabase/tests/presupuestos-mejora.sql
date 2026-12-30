-- 18/12/2026 · Presupuestos a mejorar (20261218120000_presupuestos_mejora_dueno.sql).
-- Corre SOLO contra una base descartable (scripts/test-security-sql.mjs); todo se revierte al final.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
insert into auth.users(id,email) values('00000000-0000-0000-0000-000000000006','admgen@qa.invalid') on conflict do nothing;
insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values('00000000-0000-0000-0000-000000000006','Admin general QA','admgen@qa.invalid','admin_general',true,true);

-- Presupuesto vigente (sin identidad de aplicación, como una migración): 10 × $200, costo $100.
create or replace function pg_temp.seed_quote(q text,mejora jsonb default null) returns void language plpgsql as $$
begin
 perform pg_temp.logout();
 insert into public.presupuestos(numero,cliente_id,sucursal,fecha,fecha_vencimiento,estado,metadata)
  values(q,'qa','qa',current_date,current_date+1,'vigente',jsonb_build_object('hora','10:00','descuentoPct',0,'descuento',0,'vendedor','Seller QA',
   'validezPrecio',jsonb_build_object('emitidoEn',clock_timestamp()-interval '1 hour','venceEn',clock_timestamp()+interval '23 hours'))||case when mejora is null then '{}'::jsonb else jsonb_build_object('mejora',mejora) end);
 insert into public.presupuesto_items(id,presupuesto_id,codigo,nombre,cantidad,precio,orden,metadata)
  values(format('["%s",0]',q),q,'QA','Artículo ficticio',10,200,0,'{"costo":100}');
end$$;
-- Lo que envía el sistema al responder: el presupuesto con la respuesta y, si se mejora, sus líneas con el precio nuevo.
create or replace function pg_temp.improve(q text,estado text,nuevo_precio numeric,pct numeric,extra_item jsonb default '{}',extra_lines jsonb default '[]') returns jsonb language plpgsql as $$
begin
 return jsonb_build_object(
  'presupuestos',jsonb_build_object('upsert',jsonb_build_array((select to_jsonb(p) from public.presupuestos p where numero=q)
    ||jsonb_build_object('metadata',(select metadata from public.presupuestos where numero=q)||jsonb_build_object('descuentoPct',pct,'mejora',jsonb_build_object('estado',estado,'observacion','La competencia lo tiene más barato','respuesta','Respuesta QA')))),'delete','[]'::jsonb),
  'presupuesto_items',jsonb_build_object('upsert',(select jsonb_agg(to_jsonb(i)||jsonb_build_object('precio',nuevo_precio)||extra_item) from public.presupuesto_items i where presupuesto_id=q)||extra_lines,'delete','[]'::jsonb));
end$$;

do $t$
declare r jsonb;p jsonb;l jsonb;
begin
 perform pg_temp.seed_quote('PRE-QA1','{"estado":"pedida","observacion":"La competencia lo tiene a $1.600"}');
 perform pg_temp.seed_quote('PRE-QA2');
 perform pg_temp.seed_quote('PRE-QA3','{"estado":"pedida","observacion":"Pide mejor precio"}');

 -- 1) Solo el Dueño mejora: Punto de venta, Administración y Administrador general son rechazados.
 perform pg_temp.expect_denied(3,'quote.improve',pg_temp.improve('PRE-QA1','mejorada',150,5),'{}','42501','Solo el Dueño puede mejorar presupuestos.','Punto de venta');
 perform pg_temp.expect_denied(2,'quote.improve',pg_temp.improve('PRE-QA1','mejorada',150,5),'{}','42501','Solo el Dueño puede mejorar presupuestos.','Administración');
 perform pg_temp.expect_denied(6,'quote.improve',pg_temp.improve('PRE-QA1','mejorada',150,5),'{}','42501','Solo el Dueño puede mejorar presupuestos.','Administrador general');

 -- 2) Sin pedido de mejora pendiente no se mejora.
 perform pg_temp.expect_denied(1,'quote.improve',pg_temp.improve('PRE-QA2','mejorada',150,0),'{}','42501','%pedido de mejora pendiente%','sin pedido');

 -- 3) No se puede dejar por debajo del costo, cambiar cantidades ni agregar artículos.
 perform pg_temp.expect_denied(1,'quote.improve',pg_temp.improve('PRE-QA1','mejorada',95,0),'{}','22023','%por debajo del costo%','debajo del costo');
 perform pg_temp.expect_denied(1,'quote.improve',pg_temp.improve('PRE-QA1','mejorada',105,10),'{}','22023','%por debajo del costo%','debajo del costo con descuento');
 perform pg_temp.expect_denied(1,'quote.improve',pg_temp.improve('PRE-QA1','mejorada',150,0,'{"cantidad":20}'),'{}','42501','%solo cambia el precio%','cantidad');
 perform pg_temp.expect_denied(1,'quote.improve',pg_temp.improve('PRE-QA1','mejorada',150,0,'{}',jsonb_build_array(jsonb_build_object('id','["PRE-QA1",1]','presupuesto_id','PRE-QA1','codigo','QA','nombre','Otro','cantidad',1,'precio',1,'orden',1,'metadata','{}'::jsonb))),'{}','42501','%no agrega ni quita%','línea nueva');

 -- 4) Mejora válida: precio por artículo y descuento general; vigencia nueva de 24 h sellada por el servidor.
 perform pg_temp.expect_ok(1,'quote.improve',pg_temp.improve('PRE-QA1','mejorada',150,5),'{}','mejora del dueño');
 select to_jsonb(x) into p from public.presupuestos x where numero='PRE-QA1';
 select to_jsonb(x) into l from public.presupuesto_items x where presupuesto_id='PRE-QA1';
 if (l->>'precio')::numeric<>150 or (l->'metadata'->>'costo')::numeric<>100 or (l->'metadata'->>'precioLista')::numeric<>200 then raise exception '[mejora] línea incorrecta: %',l;end if;
 if (p->'metadata'->>'descuento')::numeric<>75 or (p->'metadata'->>'descuentoPct')::numeric<>5 then raise exception '[mejora] descuento incorrecto: %',p->'metadata';end if;
 if (p->'metadata'->'validezPrecio'->>'venceEn')::timestamptz<clock_timestamp()+interval '23 hours 50 minutes' then raise exception '[mejora] no renovó la vigencia: %',p->'metadata'->'validezPrecio';end if;
 if p->'metadata'->'mejora'->>'estado'<>'mejorada' or p->'metadata'->'mejora'->>'resueltaPorId'<>'00000000-0000-0000-0000-000000000001' or p->'metadata'->'mejora'->>'resueltaPor'<>'Owner QA' then raise exception '[mejora] respuesta sin sellar: %',p->'metadata'->'mejora';end if;
 -- Pasar a caja toma el precio mejorado (precio congelado del presupuesto).
 perform pg_temp.login(3);
 if (business_internal.quote_line('PRE-QA1','pos','QA',null)->>'precio')::numeric<>150 then raise exception '[mejora] el precio congelado no es el mejorado';end if;

 -- 5) Ya respondido: no se vuelve a responder sin un pedido nuevo.
 perform pg_temp.expect_denied(1,'quote.improve',pg_temp.improve('PRE-QA1','mejorada',140,0),'{}','42501','%pedido de mejora pendiente%','ya respondido');

 -- 6) "No se puede mejorar": no cambia precios ni vigencia.
 perform pg_temp.expect_denied(1,'quote.improve',pg_temp.improve('PRE-QA3','rechazada',150,0),'{}','42501','%los precios no cambian%','rechazo con precios');
 select metadata->'validezPrecio' into r from public.presupuestos where numero='PRE-QA3';
 perform pg_temp.expect_ok(1,'quote.improve',pg_temp.improve('PRE-QA3','rechazada',200,0),'{}','no se puede mejorar');
 select to_jsonb(x) into p from public.presupuestos x where numero='PRE-QA3';
 if p->'metadata'->'validezPrecio' is distinct from r or p->'metadata'->'mejora'->>'estado'<>'rechazada' or (select precio from public.presupuesto_items where presupuesto_id='PRE-QA3')<>200 then raise exception '[rechazo] cambió el presupuesto: %',p;end if;

 -- 7) Pedir la mejora es parte de presupuestar (Punto de venta), sin tocar precios ni vigencia.
 perform pg_temp.expect_ok(3,'sale.quote',jsonb_build_object('presupuestos',jsonb_build_object('upsert',jsonb_build_array((select to_jsonb(x) from public.presupuestos x where numero='PRE-QA2')||jsonb_build_object('metadata',(select metadata from public.presupuestos where numero='PRE-QA2')||'{"mejora":{"estado":"pedida","observacion":"Pide mejor precio"}}'::jsonb)),'delete','[]'::jsonb)),'{}','pedir mejora');
 if (select metadata->'mejora'->>'estado' from public.presupuestos where numero='PRE-QA2')<>'pedida' then raise exception '[pedido] no quedó pedida';end if;
 -- Y el Punto de venta no puede renovar la vigencia por su cuenta.
 perform pg_temp.expect_denied(3,'sale.quote',jsonb_build_object('presupuestos',jsonb_build_object('upsert',jsonb_build_array((select to_jsonb(x) from public.presupuestos x where numero='PRE-QA2')||jsonb_build_object('metadata',(select metadata from public.presupuestos where numero='PRE-QA2')||jsonb_build_object('validezPrecio',jsonb_build_object('emitidoEn',clock_timestamp(),'venceEn',clock_timestamp()+interval '24 hours')))),'delete','[]'::jsonb)),'{}','42501','%no renueva la vigencia%','vendedor renueva');
 -- 8) El Punto de venta no puede marcar por su cuenta un presupuesto como mejorado.
 perform pg_temp.expect_denied(3,'sale.quote',jsonb_build_object('presupuestos',jsonb_build_object('upsert',jsonb_build_array((select to_jsonb(x) from public.presupuestos x where numero='PRE-QA2')||jsonb_build_object('metadata',(select metadata from public.presupuestos where numero='PRE-QA2')||'{"mejora":{"estado":"mejorada","respuesta":"Falso"}}'::jsonb)),'delete','[]'::jsonb)),'{}','42501','Solo el Dueño responde un pedido de mejora.','vendedor marca mejorado');
end $t$;
rollback;
select 'presupuestos-mejora: OK' as resultado;
