-- Ayudantes de pagos a cuenta corriente por sucursal (R32). Requiere tests/sql/p0-helpers.sql.

-- Deuda histórica de un cliente originada en una venta de una sucursal (sin identidad de aplicación, como una migración).
create or replace function pg_temp.seed_cc_debt(client text,sale bigint,branch text,amount numeric) returns void language plpgsql as $$
declare n integer;
begin
 perform pg_temp.logout();
 insert into public.clientes(id,nombre,limite_credito) values(client,'Cliente '||client,1000000) on conflict(id) do update set limite_credito=1000000;
 insert into public.ventas(numero,cliente_id,sucursal,vendedor,estado,condicion,modalidad,subtotal,total,descuento,descuento_pct,fecha,hora,entrega)
  values(sale,client,branch,'QA','pagado','ctacte','retiro',amount,amount,0,0,current_date,'09:00','{"tipo":"retiro"}');
 insert into public.cajas(id,canal,sucursal,abierta,monto_inicial) values(format('["pos","%s"]',branch),'pos',branch,true,0) on conflict(id) do update set abierta=true;
 select count(*) into n from public.cuenta_corriente_movimientos where cliente_id=client;
 insert into public.cuenta_corriente_movimientos(id,cliente_id,fecha,tipo,monto,comprobante,observacion,orden) values(format('["%s",%s]',client,n),client,current_date,'venta',amount,'#'||sale,'deuda QA',n);
end$$;

-- Pago general a cuenta (no ligado a una venta) en efectivo, en la caja de mostrador de la sucursal indicada.
create or replace function pg_temp.cc_payment_changes(client text,branch text,amount numeric,tag text default 'p') returns jsonb language plpgsql as $$
declare mov text='mc_pago_'||client||'_'||branch||'_'||tag;
 caja text=format('["pos","%s"]',branch);
 cmi integer=(select count(*) from public.caja_movimientos where caja_id=caja);
 ccs integer=(select count(*) from public.cuenta_corriente_movimientos where cliente_id=client);
begin
 return jsonb_build_object(
  'movimientos_caja',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',mov,'tipo','cobro_cc','canal','pos','sucursal',branch,'medio_pago','Efectivo','monto',amount,'fecha',current_date,'hora','11:00','usuario','QA','recargo',0,'metadata',jsonb_build_object('clienteId',client))),'delete','[]'::jsonb),
  'cuenta_corriente_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',format('["%s",%s]',client,ccs),'orden',ccs,'cliente_id',client,'fecha',current_date,'tipo','pago','monto',amount,'comprobante','-','observacion','Pago a cuenta - Efectivo','usuario','QA')),'delete','[]'::jsonb),
  'caja_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',format('["%s",%s]',caja,cmi),'caja_id',caja,'orden',cmi,'tipo','ingreso','descripcion','Cobro cuenta corriente - '||client||' (Efectivo)','monto',amount,'hora','11:00','medio_pago','Efectivo','usuario','QA','metadata',jsonb_build_object('movimientoId',mov))),'delete','[]'::jsonb));
end$$;
