-- P0 · idempotencia de las operaciones nuevas (request_id): reenviar la misma solicitud no duplica nada y
-- reutilizar el identificador con otro contenido se rechaza. Corre SOLO contra una base descartable.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
\i tests/sql/p0-helpers-cierres.sql
begin;
do $t$
declare req uuid;ch jsonb;r1 jsonb;r2 jsonb;ctx jsonb;n integer;
begin
 -- 1) Venta a cuenta corriente (dentro del límite; desde el 17/12/2026 nadie lo supera): el reenvío devuelve lo mismo
 --    y deja UNA sola deuda.
 perform pg_temp.seed_cc('i1',1000,9801,150);
 req=gen_random_uuid();ch=pg_temp.cc_collect_changes('i1',9801,150);ctx='{}'::jsonb;
 perform pg_temp.login(1);
 r1=public.commit_business_operation('sale.collect',ch,pg_temp.rev(),req,ctx);
 r2=public.commit_business_operation('sale.collect',ch,pg_temp.rev(),req,ctx);
 if (r1->>'revision')<>(r2->>'revision') then raise exception '[idempotencia] el reenvío avanzó la revisión';end if;
 if pg_temp.cc_balance('i1')<>150 then raise exception '[idempotencia] duplicó la deuda';end if;
 -- El mismo identificador con otro contenido se rechaza.
 begin
  perform public.commit_business_operation('sale.collect',ch,pg_temp.rev(),req,jsonb_build_object('nota','Otro contenido distinto del original'));
  raise exception '[idempotencia] se aceptó el mismo identificador con otro contenido';
 exception when sqlstate '42501' then if sqlerrm not like '%pertenece a otra solicitud%' then raise exception 'mensaje inesperado: %',sqlerrm;end if;end;

 -- 2) Ajuste de rendición: un reenvío no duplica el evento ni el control previo.
 perform pg_temp.seed_cierre('iz1','controlado',1000,1000,array[]::text[]);
 req=gen_random_uuid();ch=pg_temp.cierre_event('iz1',jsonb_build_object('tipo','ajuste_rendicion','campo','efectivo','nuevo',900,'motivo','Se contó mal el efectivo del sobre'));
 perform pg_temp.login(1);
 r1=public.commit_business_operation('cash.adjust',ch,pg_temp.rev(),req,'{}');
 r2=public.commit_business_operation('cash.adjust',ch,pg_temp.rev(),req,'{}');
 if jsonb_array_length(pg_temp.cierre_events('iz1'))<>1 then raise exception '[idempotencia] se duplicó el ajuste';end if;
 begin
  perform public.commit_business_operation('cash.adjust',pg_temp.cierre_event('iz1',jsonb_build_object('tipo','ajuste_rendicion','campo','efectivo','nuevo',800,'motivo','Otro ajuste con el mismo identificador')),pg_temp.rev(),req,'{}');
  raise exception '[idempotencia] se aceptó el mismo identificador con otro contenido';
 exception when sqlstate '42501' then if sqlerrm not like '%pertenece a otra solicitud%' then raise exception 'mensaje inesperado: %',sqlerrm;end if;end;

 -- 3) Transferencia: un reenvío de la acreditación no duplica el evento de conciliación.
 perform pg_temp.seed_transfer('im1',9802,'i3',300);
 perform pg_temp.seed_cierre('iz2','controlado',300,300,array['im1']);
 req=gen_random_uuid();ch=qa.change('movimientos_caja','im1',jsonb_build_object('acreditacion','acreditada'))||pg_temp.cierre_event('iz2',jsonb_build_object('tipo','conciliacion','movimientoId','im1'));
 perform pg_temp.login(2);
 perform public.commit_business_operation('transfer.verify',ch,pg_temp.rev(),req,'{}');
 perform public.commit_business_operation('transfer.verify',ch,pg_temp.rev(),req,'{}');
 if jsonb_array_length(pg_temp.cierre_events('iz2'))<>1 then raise exception '[idempotencia] se duplicó la conciliación';end if;

 -- 4) Transferencia rechazada: reenviar el rechazo (nuevo identificador) no duplica la deuda: el estado ya no es pendiente.
 perform pg_temp.seed_transfer('im2',9803,'i4',200);
 perform pg_temp.login(2);
 ch=qa.change('movimientos_caja','im2',jsonb_build_object('acreditacion','rechazada','metadata',jsonb_build_object('motivoRechazo','No llegó la acreditación al banco')));
 perform public.commit_business_operation('transfer.verify',ch,pg_temp.rev(),gen_random_uuid(),'{}');
 perform pg_temp.expect_denied(2,'transfer.verify',ch,'{}','22023','%ya fue resuelta%','repetir el rechazo con otro identificador');
 -- 5) Reclamo de un faltante: reenviar la misma solicitud (mismo request_id) no duplica el reclamo ni el cargo.
 perform pg_temp.seed_transfer('im3',9804,'i5',500);
 perform pg_temp.login(2);
 perform public.commit_business_operation('transfer.verify',qa.change('movimientos_caja','im3',jsonb_build_object('acreditacion','acreditada','metadata',jsonb_build_object('diferencia',jsonb_build_object('recibido',450,'motivo','Comisión bancaria descontada')))),pg_temp.rev(),gen_random_uuid(),'{}');
 req=gen_random_uuid();
 ch=qa.change('movimientos_caja','im3',jsonb_build_object('metadata',(select metadata||jsonb_build_object('diferencia',metadata->'diferencia'||jsonb_build_object('resolucion','en_reclamo','motivoResolucion','Se reclama el faltante al cliente')) from public.movimientos_caja where id='im3')))
  ||jsonb_build_object('cuenta_corriente_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','["i5",900]','cliente_id','i5','tipo','venta','monto',50,'fecha',current_date,'comprobante','#9804','observacion','Reclamo de diferencia de transferencia','usuario','QA')),'delete','[]'::jsonb));
 perform pg_temp.login(1);
 perform public.commit_business_operation('transfer.resolve',ch,pg_temp.rev(),req,'{}');
 perform public.commit_business_operation('transfer.resolve',ch,pg_temp.rev(),req,'{}');
 if (select count(*) from public.cuenta_corriente_movimientos where cliente_id='i5' and observacion like 'Reclamo%')<>1 then raise exception '[idempotencia] se duplicó el cargo del reclamo';end if;
end $t$;
rollback;
select 'p0-idempotencia: OK' as resultado;
