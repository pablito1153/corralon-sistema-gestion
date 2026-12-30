-- Ayudantes de cierres y transferencias (R28, R30, R31). Requiere tests/sql/p0-helpers.sql y los fixtures (esquema qa).

-- Transferencia pendiente de una venta (se carga sin identidad de aplicación, como una migración).
create or replace function pg_temp.seed_transfer(mov text,sale bigint,client text,amount numeric) returns void language plpgsql as $$
begin
 perform pg_temp.logout();
 insert into public.clientes(id,nombre,limite_credito) values(client,'Cliente '||client,1000000) on conflict(id) do nothing;
 insert into public.ventas(numero,cliente_id,sucursal,vendedor,estado,condicion,modalidad,subtotal,total,descuento,descuento_pct,fecha,hora,entrega)
  values(sale,client,'qa','QA','pagado','contado','retiro',amount,amount,0,0,current_date,'09:00','{"tipo":"retiro"}') on conflict(numero) do nothing;
 insert into public.movimientos_caja(id,tipo,canal,sucursal,medio_pago,monto,fecha,acreditacion,pedido_numero,pedido_venta_numero) values(mov,'venta','pos','qa','Transferencia',amount,current_date,'pendiente',sale,null);
end$$;

-- Cierre rendido (contado, esperado) cuyo detalle incluye las transferencias indicadas como «A acreditar».
create or replace function pg_temp.seed_cierre(cid text,estado text,contado numeric,esperado numeric,movs text[]) returns void language plpgsql as $$
declare rows jsonb=(select coalesce(jsonb_agg(jsonb_build_object('sourceId',m,'medio','Transferencia','estado','A acreditar','monto',100)),'[]'::jsonb) from unnest(movs) m);
begin
 perform pg_temp.logout();
 insert into public.cierres_caja(id,canal,sucursal,estado,fecha,usuario,turno,contado,esperado,diferencia,monto_inicial,fondo_siguiente,controlado_por,fecha_control,recontado,metadata)
 values(cid,'pos','qa',estado,current_date,'Cajera QA','mañana',contado,esperado,contado-esperado,0,0,
  case when estado='controlado' then 'Dueño QA' end,case when estado='controlado' then current_date end,case when estado='controlado' then contado end,
  jsonb_build_object('detalleCierre',jsonb_build_object('version',1,'rows',rows,'totals',jsonb_build_object('neto',esperado)),'sesionId','s-'||cid,'rendidoEn',clock_timestamp(),
   'fechaCierre',to_char(current_date,'DD/MM/YYYY'),'horaCierre','09:00','chequesContado',jsonb_build_object('monto',0,'cantidad',0))
  ||case when estado='controlado' then jsonb_build_object('obsControl','ok','diferenciaControl',0,'controladoPorId','00000000-0000-0000-0000-000000000001','controladoEn',clock_timestamp(),'verificacion','{"por":"Dueño QA"}'::jsonb) else '{}'::jsonb end);
end$$;

-- Cambios para agregar un evento al historial de un cierre (el cliente propone el contenido; el servidor lo completa).
create or replace function pg_temp.cierre_event(cid text,ev jsonb) returns jsonb language plpgsql as $$
declare md jsonb=(select metadata from public.cierres_caja where id=cid);
begin
 return qa.change('cierres_caja',cid,jsonb_build_object('metadata',md||jsonb_build_object('eventos',coalesce(md->'eventos','[]'::jsonb)||jsonb_build_array(ev))));
end$$;

create or replace function pg_temp.cierre_events(cid text) returns jsonb language sql as $$select coalesce(metadata->'eventos','[]'::jsonb) from public.cierres_caja where id=cid$$;
