-- 18/12/2026 · POSNET TOBA como medio de pago propio (20261218140000_toba_posnet_tercero.sql).
-- Corre SOLO contra una base descartable (scripts/test-security-sql.mjs); todo se revierte al final.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;

-- Venta de mostrador esperando cobro, de contado, con caja abierta (sin identidad de aplicación, como una migración).
create or replace function pg_temp.seed_sale(sale bigint,amount numeric) returns void language plpgsql as $$
begin
 perform pg_temp.logout();
 insert into public.ventas(numero,cliente_id,sucursal,vendedor,estado,condicion,modalidad,subtotal,total,descuento,descuento_pct,fecha,hora,entrega)
  values(sale,'qa','qa','QA','esperando_cobro','contado','retiro',amount,amount,0,0,current_date,'10:00','{"tipo":"retiro"}');
 insert into public.venta_items(id,venta_numero,codigo,nombre,cantidad,precio,costo,es_combo,componentes) values(format('[%s,0]',sale),sale,'QA','Artículo ficticio',1,amount,100,false,'[]');
 insert into public.cajas(id,canal,sucursal,abierta,monto_inicial) values('["pos","qa"]','pos','qa',true,0) on conflict(id) do update set abierta=true;
end$$;

-- Lo que envía el sistema al cobrar con «TOBA»: venta pagada, recibo, cobro con la ficha y el movimiento del turno.
create or replace function pg_temp.toba_collect(sale bigint,amount numeric,recargo numeric,cupon text,ficha jsonb) returns jsonb language plpgsql as $$
declare mov text='mc_toba_'||sale; ent text='ent_toba_'||sale; cmi integer=(select count(*) from public.caja_movimientos where caja_id='["pos","qa"]');
begin
 return jsonb_build_object(
  'ventas',jsonb_build_object('upsert',jsonb_build_array((select to_jsonb(v) from public.ventas v where v.numero=sale)||jsonb_build_object('fecha_cobro',current_date,'estado','pagado','medio_pago','TOBA','cobrado_por','QA','vuelto',0,'modalidad','retiro')),'delete','[]'::jsonb),
  'venta_pagos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',format('[%s,0]',sale),'venta_numero',sale,'medio','TOBA','monto',amount,'recargo',recargo,'plan_id','tbp-3','cupon',cupon,'metadata',jsonb_build_object('movimientoId',mov,'recibo',1,'toba',ficha))),'delete','[]'::jsonb),
  'movimientos_caja',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',mov,'pedido_numero',sale,'tipo','venta','canal','pos','sucursal','qa','medio_pago','TOBA','monto',amount,'fecha',current_date,'hora','10:00','usuario','QA','recargo',recargo,'plan_id','tbp-3','cupon',cupon,'metadata',jsonb_build_object('toba',ficha))),'delete','[]'::jsonb),
  'entregas',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',ent,'pedido_numero',sale,'cliente_id','qa','sucursal','qa','direccion','Retira en galpón','fecha_prevista',current_date,'estado','listo_despacho',
    'historial',jsonb_build_array(jsonb_build_object('estado','listo_despacho','fecha','01/01/2026','usuario','QA')),'metadata','{"tipo":"inmediata","despacho":"galpon","ubicacion":"","aCobrar":0,"cobrado":true}'::jsonb)),'delete','[]'::jsonb),
  'entrega_items',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',format('["%s",0]',ent),'entrega_id',ent,'codigo','QA','nombre','Artículo ficticio','cantidad',1,'precio',amount,'costo',100)),'delete','[]'::jsonb),
  'caja_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',format('["[\"pos\",\"qa\"]",%s]',cmi),'caja_id','["pos","qa"]','orden',cmi,'tipo','venta','descripcion','Venta pedido #'||sale||' (POSNET TOBA)','monto',amount,'hora','10:00','medio_pago','TOBA','usuario','QA','metadata',jsonb_build_object('movimientoId',mov,'clienteId','qa','recargo',recargo,'cupon',cupon,'toba',ficha))),'delete','[]'::jsonb))
  ||jsonb_build_object(
  'stock_sucursal',jsonb_build_object('upsert',jsonb_build_array((select to_jsonb(s)||jsonb_build_object('cantidad',greatest(0,s.cantidad-1)) from public.stock_sucursal s where s.id='["QA","qa"]')),'delete','[]'::jsonb),
  'movimientos_stock',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','ms_toba_'||sale,'codigo','QA','tipo','egreso','cantidad',1,'sucursal','qa','usuario','QA','observacion','Venta pedido #'||sale,'fecha',current_date,'hora','10:00')),'delete','[]'::jsonb));
end$$;

create or replace function pg_temp.ficha(amount numeric,recargo numeric) returns jsonb language sql as $$
 select jsonb_build_object('version',2,'posnet','TOBA','procesadoPor','TOBA','facturadoPor','TOBA','tarjetaId','tbt-visa','tarjeta','Visa crédito','planId','tbp-3','plan','',
  'cuotas',3,'recargoPct',15,'importeOriginal',amount,'recargo',recargo,'total',amount+recargo,'valorCuota',round((amount+recargo)/3,2),'cupon','000123',
  'liquidacion',jsonb_build_object('estado','pendiente','margenComercial',null,'tratamientoIva',null,'compensacionDeuda',null,'reintegroBancario',null,'saldoComercial',null,'liquidaciones','[]'::jsonb))$$;

do $t$
declare snap jsonb;toba jsonb;
begin
 -- 1) Sin tarjeta o con importes que no cierran: rechazado, sin escribir nada.
 perform pg_temp.seed_sale(9301,1000);
 perform pg_temp.expect_denied(2,'sale.collect',pg_temp.toba_collect(9301,1000,150,'',pg_temp.ficha(1000,150)||'{"tarjeta":""}'),'{}','22023','%POSNET TOBA%','sin tarjeta');
 -- El número de cupón es opcional desde el 22/12 (20261222205741): el cobro sin cupón se prueba al final.
 perform pg_temp.expect_denied(2,'sale.collect',pg_temp.toba_collect(9301,1000,150,'000123',pg_temp.ficha(1000,150)||'{"total":1100}'),'{}','22023','%POSNET TOBA%','total incoherente');
 perform pg_temp.expect_denied(2,'sale.collect',pg_temp.toba_collect(9301,1000,150,'000123',pg_temp.ficha(1000,150)-'version'),'{}','22023','%POSNET TOBA%','sin ficha');
 if exists(select 1 from public.movimientos_caja where medio_pago='TOBA') then raise exception '[rechazos] quedó un cobro TOBA escrito';end if;

 -- 2) Cobro válido: la venta queda pagada y el cobro guarda la ficha, el cupón y el recargo.
 perform pg_temp.expect_ok(2,'sale.collect',pg_temp.toba_collect(9301,1000,150,'000123',pg_temp.ficha(1000,150)),'{}','cobro TOBA');
 if (select estado from public.ventas where numero=9301)<>'pagado' then raise exception '[cobro] la venta no quedó pagada';end if;
 if (select cupon from public.movimientos_caja where id='mc_toba_9301')<>'000123' or (select recargo from public.movimientos_caja where id='mc_toba_9301')<>150 then raise exception '[cobro] cupón o recargo no guardados';end if;
 if (select metadata->'toba'->>'facturadoPor' from public.movimientos_caja where id='mc_toba_9301')<>'TOBA' then raise exception '[cobro] falta la ficha histórica';end if;

 -- 3) El corte del turno lo informa como no dinerario: no suma al efectivo ni a los ingresos de Peuser.
 select business_internal.cash_session_snapshot(to_jsonb(c)) into snap from public.cajas c where id='["pos","qa"]';
 select value into toba from jsonb_array_elements(snap->'totals'->'medios') value where value->>'medio'='TOBA';
 if toba is null or (toba->>'noDinerario')::boolean is not true or (toba->>'ingresos')::numeric<>0 or (toba->>'interes')::numeric<>0 then raise exception '[corte] TOBA debía ser no dinerario: %',toba;end if;
 if coalesce((snap->'totals'->>'ingresos')::numeric,0)<>0 then raise exception '[corte] lo cobrado por TOBA entró como ingreso: %',snap->'totals';end if;

 -- 4) TOBA no sirve para pagar cuenta corriente (solo ventas y pedidos).
 perform pg_temp.logout();
 perform pg_temp.expect_denied(2,'account.collect',jsonb_build_object('movimientos_caja',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','mc_toba_cc','tipo','cobro_cc','canal','pos','sucursal','qa','medio_pago','TOBA','monto',100,'fecha',current_date,'hora','10:00','usuario','QA','recargo',0,'cupon','1','metadata',jsonb_build_object('clienteId','qa','toba',pg_temp.ficha(100,0)))),'delete','[]'::jsonb)),'{}','22023','%POSNET TOBA%','cuenta corriente');
 -- 5) Sin número de cupón también se cobra.
 perform pg_temp.logout();
 perform pg_temp.seed_sale(9309,1000);
 perform pg_temp.expect_ok(2,'sale.collect',pg_temp.toba_collect(9309,1000,150,'',pg_temp.ficha(1000,150)),'{}','cobro TOBA sin cupón');
end$t$;

rollback;
select 'toba-posnet: OK' as resultado;
