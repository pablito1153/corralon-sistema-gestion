-- 23/12/2026 · Corregir una venta cobrada. Corre SOLO contra una base descartable; todo se revierte.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
create or replace function pg_temp.fix(who integer,p jsonb,expected_state text default null,message_like text default null,label text default '',req uuid default gen_random_uuid()) returns jsonb language plpgsql as $$
declare r jsonb;before_rev bigint=pg_temp.rev();
begin
 perform pg_temp.login(who);
 begin r=public.correct_sale(p,req);
 exception when others then
  if expected_state is null then raise exception '[%] se esperaba aceptación pero llegó % «%»',label,sqlstate,sqlerrm;end if;
  if sqlstate<>expected_state or sqlerrm not like message_like then raise exception '[%] se esperaba % «%» pero llegó % «%»',label,expected_state,message_like,sqlstate,sqlerrm;end if;
  if pg_temp.rev()<>before_rev or coalesce(current_setting('peuser.sale_correct',true),'')='on' then raise exception '[%] el rechazo dejó rastros',label;end if;
  perform pg_temp.logout();return null;
 end;
 perform pg_temp.logout();
 if expected_state is not null then raise exception '[%] fue ACEPTADA y debía rechazarse',label;end if;
 return r;
end$$;
create or replace function pg_temp.stk() returns numeric language sql as $$select cantidad from public.stock_sucursal where producto_codigo='QA' and sucursal='qa'$$;
-- Venta cobrada de otro artículo, con un cobro en un turno (abierto o ya cerrado).
create or replace function pg_temp.sold(n bigint,total numeric,medio text,acred text,cierre text default null,extra jsonb default '{}') returns void language plpgsql as $$
begin
 perform pg_temp.logout();
 insert into public.ventas(numero,cliente_id,sucursal,vendedor,estado,condicion,modalidad,subtotal,total,descuento,descuento_pct,fecha,hora,entrega,medio_pago) values(n,'cv','qa','QA','pagado','contado','retiro',total,total,0,0,current_date-1,'10:00','{"tipo":"retiro"}',medio);
 insert into public.venta_items(id,venta_numero,orden,codigo,nombre,cantidad,precio,costo,es_combo,componentes,metadata) values(format('[%s,0]',n),n,0,'CV2','Otro artículo',1,total,10,false,'[]','{"despacho":"galpon"}');
 insert into public.movimientos_caja(id,pedido_numero,pedido_venta_numero,tipo,canal,sucursal,medio_pago,monto,fecha,hora,usuario,acreditacion,recargo,metadata) values('mc_cv_'||n,n,null,'venta','pos','qa',medio,total,current_date-1,'10:05','Cajera',acred,0,extra);
 insert into public.venta_pagos(id,venta_numero,orden,medio,monto,recargo,metadata) values(format('[%s,0]',n),n,0,medio,total,0,jsonb_build_object('movimientoId','mc_cv_'||n,'recibo',1));
 insert into public.entregas(id,pedido_numero,pedido_venta_numero,cliente_id,sucursal,direccion,fecha_prevista,estado,historial,metadata) values('ent_cv_'||n,n,null,'cv','qa','Retira en galpón',current_date,'entregado','[]','{"tipo":"inmediata","despacho":"galpon"}');
 insert into public.entrega_items(id,entrega_id,orden,codigo,nombre,cantidad,precio,costo) values(format('["ent_cv_%s",0]',n),'ent_cv_'||n,0,'CV2','Otro artículo',1,total,10);
 if cierre is null then
  insert into public.caja_movimientos(id,caja_id,orden,tipo,descripcion,monto,hora,medio_pago,usuario,metadata) values('cm_cv_'||n,'["pos","qa"]',(select count(*) from public.caja_movimientos where caja_id='["pos","qa"]'),'venta','Venta pedido #'||n,total,'10:05',medio,'Cajera',jsonb_build_object('movimientoId','mc_cv_'||n));
 else
  insert into public.cierres_caja(id,canal,sucursal,fecha,usuario,monto_inicial,esperado,contado,diferencia,estado,metadata) values(cierre,'pos','qa',current_date-1,'Cajera',0,total,total,0,'controlado',
   jsonb_build_object('detalleCierre',jsonb_build_object('version',1,'rows',jsonb_build_array(jsonb_build_object('source','cobro','sourceId','mc_cv_'||n,'medio',medio,'base',total)))));
 end if;
end$$;
do $t$
declare p numeric;r jsonb;v public.ventas;m public.movimientos_caja;e jsonb;req uuid=gen_random_uuid();ch jsonb;antes numeric;
begin
 perform pg_temp.logout();
 insert into public.clientes(id,nombre,limite_credito) values('cv','Cliente corrección',0);
 insert into public.productos select (jsonb_populate_record(null::public.productos,to_jsonb(x)||'{"codigo":"CV2","nombre":"Otro artículo"}')).* from public.productos x where codigo='QA';
 insert into public.cajas(id,canal,sucursal,abierta,monto_inicial) values('["pos","qa"]','pos','qa',true,0) on conflict(id) do update set abierta=true;
 update public.stock_sucursal set cantidad=5 where producto_codigo='QA' and sucursal='qa';
 select business_internal.product_price(x,'pos') into p from public.productos x where codigo='QA';

 -- 1) Transferencia que entró por más: se agrega lo olvidado, el importe pasa a ser el que entró y la diferencia se cierra.
 perform pg_temp.sold(980001,1000,'Transferencia','acreditada','ci_cv_1',jsonb_build_object('diferencia',jsonb_build_object('declarado',1000,'recibido',1000+2*p,'diferencia',2*p,'estado','abierta','motivo','no coincide')));
 ch=jsonb_build_object('numero',980001,'motivo','Se olvidó cargar un artículo','antes',jsonb_build_object('total',1000,'cobrado',1000),
  'items',jsonb_build_array(jsonb_build_object('codigo','QA','cantidad',2,'precio',p,'despacho','galpon')),'pagos',jsonb_build_array(jsonb_build_object('id','[980001,0]','medio','Transferencia','monto',1000+2*p)));
 perform pg_temp.fix(3,ch,'42501','Solo el Dueño%','un vendedor');
 perform pg_temp.fix(1,ch||'{"motivo":"corto"}','22023','%motivo%','sin motivo');
 perform pg_temp.fix(1,ch||'{"pagos":[]}','22023','Lo vendido%no coinciden.','no coincide');
 perform pg_temp.fix(1,ch||'{"antes":{"total":1,"cobrado":1}}','PT409','%cambió%','desactualizada');
 perform pg_temp.fix(1,jsonb_set(ch,'{pagos,0,monto}',to_jsonb(1000+3*p)),'22023','%se acreditó por%','importe distinto del que entró');
 perform pg_temp.fix(1,jsonb_set(ch,'{items,0,cantidad}','6'),'22023','No alcanza el stock%','sin stock');
 perform pg_temp.fix(1,jsonb_set(ch,'{items,0,precio}',to_jsonb(p-1)),'42501','El precio no coincide%','precio inventado');
 perform pg_temp.expect_denied(1,'sale.correct','{}','{}','42501','%no permite la operación%','por la puerta común');perform pg_temp.logout();
 r=pg_temp.fix(1,ch,null,null,'corrección',req);
 if pg_temp.fix(1,ch,null,null,'repetida',req) is distinct from r then raise exception '[idempotencia]';end if;
 select * into v from public.ventas where numero=980001;select * into m from public.movimientos_caja where id='mc_cv_980001';
 if v.total<>1000+2*p or v.subtotal<>v.total or v.estado<>'pagado' or jsonb_array_length(v.metadata->'correcciones')<>1 or (v.metadata#>>'{correcciones,0,antes,total}')::numeric<>1000 then raise exception '[venta] %',to_jsonb(v);end if;
 if m.monto<>1000+2*p or m.metadata?'diferencia' or m.acreditacion<>'acreditada' or m.fecha<>current_date-1 or m.metadata#>>'{correcciones,0,diferencia,estado}'<>'abierta' then raise exception '[cobro] %',to_jsonb(m);end if;
 if pg_temp.stk()<>3 or (select count(*) from public.movimientos_stock where codigo='QA' and observacion='Venta pedido #980001 (corrección)' and cantidad=2)<>1 then raise exception '[stock] %',pg_temp.stk();end if;
 if not exists(select 1 from public.entrega_items where id='["ent_cv_980001",1]' and codigo='QA' and cantidad=2) or not exists(select 1 from public.venta_items where id='[980001,1]' and precio=p and metadata?'ivaPct') then raise exception '[renglón]';end if;
 select metadata->'eventos'->0 into e from public.cierres_caja where id='ci_cv_1';
 if e->>'tipo'<>'correccion_venta' or (e->>'efectivo')::numeric<>0 or (e#>>'{cambios,0,despues,monto}')::numeric<>1000+2*p or (select esperado from public.cierres_caja where id='ci_cv_1')<>1000 then raise exception '[cierre] %',e;end if;

 -- 2) Efectivo que en parte fue transferencia, en un turno cerrado: baja el efectivo esperado y la transferencia queda por verificar.
 perform pg_temp.sold(980002,1000,'Efectivo',null,'ci_cv_2');
 perform pg_temp.fix(1,jsonb_build_object('numero',980002,'motivo','Pagó una parte por transferencia','antes','{"total":1000,"cobrado":1000}'::jsonb,'pagos','[{"id":"[980002,0]","medio":"Efectivo","monto":600},{"medio":"Transferencia","monto":400,"ordenante":"Quien Paga"}]'::jsonb),null,null,'repartir');
 select * into m from public.movimientos_caja where pedido_numero=980002 and medio_pago='Transferencia';
 if m.monto<>400 or m.acreditacion<>'pendiente' or m.metadata->>'ordenante'<>'Quien Paga' or m.fecha<>current_date-1 or (select medio_pago from public.ventas where numero=980002)<>'Mixto' then raise exception '[repartir] %',to_jsonb(m);end if;
 select metadata->'eventos'->0 into e from public.cierres_caja where id='ci_cv_2';
 if (e->>'efectivo')::numeric<>-400 or jsonb_array_length(e->'cambios')<>2 then raise exception '[efectivo del cierre] %',e;end if;
 -- La transferencia agregada recién existe en el evento: una segunda corrección también la encuentra.
 perform pg_temp.fix(1,jsonb_build_object('numero',980002,'motivo','Al final fue todo en efectivo','antes','{"total":1000,"cobrado":1000}'::jsonb,'pagos','[{"id":"[980002,1]","medio":"Efectivo","monto":400}]'::jsonb),null,null,'volver a efectivo');
 if (select sum((x->>'efectivo')::numeric) from public.cierres_caja c,jsonb_array_elements(c.metadata->'eventos') x where c.id='ci_cv_2')<>0 or (select medio_pago from public.ventas where numero=980002)<>'Efectivo' or (select acreditacion from public.movimientos_caja where id=m.id) is not null then raise exception '[segunda corrección]';end if;

 -- 3) Turno abierto y más cantidad de un renglón que ya estaba: se mantiene su precio y el turno refleja el importe nuevo.
 perform pg_temp.sold(980003,1000,'Efectivo',null);
 insert into public.stock_sucursal(id,producto_codigo,sucursal,cantidad) values('["CV2","qa"]','CV2','qa',4) on conflict(id) do update set cantidad=4;
 perform pg_temp.fix(1,jsonb_build_object('numero',980003,'motivo','Llevó dos y se cargó uno','antes','{"total":1000,"cobrado":1000}'::jsonb,'items','[{"itemId":"[980003,0]","cantidad":1}]'::jsonb,'pagos','[{"id":"[980003,0]","medio":"Efectivo","monto":2000}]'::jsonb),null,null,'más cantidad');
 if (select cantidad from public.venta_items where id='[980003,0]')<>2 or (select cantidad from public.entrega_items where id='["ent_cv_980003",0]')<>2 or (select monto from public.caja_movimientos where id='cm_cv_980003')<>2000 or (select total from public.ventas where numero=980003)<>2000 or (select cantidad from public.stock_sucursal where id='["CV2","qa"]')<>3 then raise exception '[más cantidad]';end if;
 perform pg_temp.fix(1,jsonb_build_object('numero',980003,'motivo','Sin ningún cambio real','antes','{"total":2000,"cobrado":2000}'::jsonb,'pagos','[{"id":"[980003,0]","medio":"Efectivo","monto":2000}]'::jsonb),'22023','No hay nada%','sin cambios');

 -- 4) Lo que no se puede corregir desde acá.
 perform pg_temp.sold(980004,1000,'Transferencia','acreditada');
 perform pg_temp.fix(1,jsonb_build_object('numero',980004,'motivo','Cambiar a efectivo','antes','{"total":1000,"cobrado":1000}'::jsonb,'pagos','[{"id":"[980004,0]","medio":"Efectivo","monto":1000}]'::jsonb),'22023','%revertí la acreditación%','acreditada');
 perform pg_temp.sold(980005,1000,'Cheque',null);
 perform pg_temp.fix(1,jsonb_build_object('numero',980005,'motivo','Cambiar el cheque','antes','{"total":1000,"cobrado":1000}'::jsonb,'pagos','[{"id":"[980005,0]","medio":"Cheque","monto":900}]'::jsonb),'22023','%no se corrige desde acá%','cheque');
 update public.ventas set estado='pendiente_pago' where numero=980005;
 perform pg_temp.fix(1,jsonb_build_object('numero',980005,'motivo','Todavía sin cobrar','antes','{"total":1000,"cobrado":1000}'::jsonb),'22023','Solo se corrige una venta ya cobrada%','pendiente');
end $t$;
rollback;
select 'corregir-venta: OK' as resultado;
