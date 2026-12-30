-- Ayudantes compartidos por las pruebas SQL de P0 (testing-correcciones). Solo para bases descartables.
-- Se cargan con \i desde cada prueba; crean funciones temporales de la sesión y no dejan nada en la base.

-- Identidades ficticias de tests/sql/fixtures.sql: 1 dueño, 2 administración, 3 punto de venta.
create or replace function pg_temp.login(n integer) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-'||lpad(n::text,12,'0'),true);end$$;
create or replace function pg_temp.logout() returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub','',true);end$$;

create or replace function pg_temp.rev() returns bigint language sql as $$select revision from public.business_revision where id$$;

-- Prepara (sin identidad de aplicación, como una migración) un cliente con cuenta corriente, una venta
-- esperando cobro a cuenta y una caja de mostrador abierta en la sucursal ficticia 'qa'.
create or replace function pg_temp.seed_cc(client text,credit numeric,sale bigint,amount numeric,balance numeric default 0,modalidad text default 'retiro') returns void language plpgsql as $$
begin
 perform pg_temp.logout();
 insert into public.clientes(id,nombre,limite_credito) values(client,'Cliente '||client,credit) on conflict(id) do update set limite_credito=excluded.limite_credito;
 insert into public.ventas(numero,cliente_id,sucursal,vendedor,estado,condicion,modalidad,subtotal,total,descuento,descuento_pct,fecha,hora,entrega)
  values(sale,client,'qa','QA','esperando_cobro','ctacte',modalidad,amount,amount,0,0,current_date,'10:00',case when modalidad='reparto' then '{"tipo":"envio","direccion":"Dirección QA"}'::jsonb else '{"tipo":"retiro"}'::jsonb end);
 insert into public.venta_items(id,venta_numero,codigo,nombre,cantidad,precio,costo,es_combo,componentes) values(format('[%s,0]',sale),sale,'QA','Artículo ficticio',1,amount,100,false,'[]');
 insert into public.cajas(id,canal,sucursal,abierta,monto_inicial) values('["pos","qa"]','pos','qa',true,0) on conflict(id) do update set abierta=true;
 if balance<>0 then
  insert into public.cuenta_corriente_movimientos(id,cliente_id,fecha,tipo,monto,comprobante,observacion) values(format('["%s",90]',client),client,current_date,'venta',balance,'#0','saldo previo QA');
 end if;
end$$;

-- Carga exactamente lo que envía el cliente al cobrar una venta a cuenta corriente (captura real de partial-payments).
create or replace function pg_temp.cc_collect_changes(client text,sale bigint,amount numeric,seq integer default null,modalidad text default 'retiro') returns jsonb language plpgsql as $$
declare mov text='mc_qa_'||sale; ent text='ent_qa_'||sale; cmi integer=(select count(*) from public.caja_movimientos where caja_id='["pos","qa"]'); ccs integer=coalesce(seq,(select count(*) from public.cuenta_corriente_movimientos where cliente_id=client));
begin
 return jsonb_build_object(
  'ventas',jsonb_build_object('upsert',jsonb_build_array((select to_jsonb(v) from public.ventas v where v.numero=sale)||jsonb_build_object('fecha_cobro',current_date,'estado','pagado','medio_pago','Cuenta corriente','cobrado_por','QA','vuelto',0,'modalidad',modalidad)),'delete','[]'::jsonb),
 'venta_pagos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',format('[%s,0]',sale),'venta_numero',sale,'medio','Cuenta corriente','monto',amount,'recargo',0,'metadata',jsonb_build_object('movimientoId',mov,'recibo',1))),'delete','[]'::jsonb),
  'movimientos_caja',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',mov,'pedido_numero',sale,'tipo','venta','canal','pos','sucursal','qa','medio_pago','Cuenta corriente','monto',amount,'fecha',current_date,'hora','10:00','usuario','QA','recargo',0,'metadata','{}'::jsonb)),'delete','[]'::jsonb),
  'entregas',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',ent,'pedido_numero',sale,'cliente_id',client,'sucursal','qa','direccion','Retira en galpón','fecha_prevista',current_date,'estado',case when modalidad='reparto' then 'pendiente' else 'listo_despacho' end,
    'historial',jsonb_build_array(jsonb_build_object('estado',case when modalidad='reparto' then 'pendiente' else 'listo_despacho' end,'fecha','01/01/2026','usuario','QA')),'metadata',case when modalidad='reparto' then '{"tipo":"reparto","despacho":"galpon","recibe":"","ubicacion":"","faltantes":{"QA":1},"aCobrar":0,"cobrado":true}'::jsonb else '{"tipo":"inmediata","despacho":"galpon","ubicacion":"","aCobrar":0,"cobrado":true}'::jsonb end)),'delete','[]'::jsonb),
  'entrega_items',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',format('["%s",0]',ent),'entrega_id',ent,'codigo','QA','nombre','Artículo ficticio','cantidad',1,'precio',amount,'costo',100)),'delete','[]'::jsonb),
  'cuenta_corriente_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',format('["%s",%s]',client,ccs),'cliente_id',client,'fecha',current_date,'tipo','venta','monto',amount,'comprobante','#'||sale,'observacion','Venta a cuenta corriente','usuario','QA')),'delete','[]'::jsonb),
  'caja_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',format('["[\"pos\",\"qa\"]",%s]',cmi),'caja_id','["pos","qa"]','orden',cmi,'tipo','venta','descripcion','Venta pedido #'||sale||' (Cuenta corriente)','monto',amount,'hora','10:00','medio_pago','Cuenta corriente','usuario','QA','metadata',jsonb_build_object('movimientoId',mov,'clienteId',client))),'delete','[]'::jsonb))
  -- Desde el 23/12/2026 lo que retira el cliente se descuenta al cobrar.
  ||case when modalidad='reparto' then '{}'::jsonb else jsonb_build_object(
  'stock_sucursal',jsonb_build_object('upsert',jsonb_build_array((select to_jsonb(s)||jsonb_build_object('cantidad',greatest(0,s.cantidad-1)) from public.stock_sucursal s where s.id='["QA","qa"]')),'delete','[]'::jsonb),
  'movimientos_stock',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','ms_qa_'||sale,'codigo','QA','tipo','egreso','cantidad',1,'sucursal','qa','usuario','QA','observacion','Venta pedido #'||sale,'fecha',current_date,'hora','10:00')),'delete','[]'::jsonb)) end;
end$$;
