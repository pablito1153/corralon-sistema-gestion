
begin;
select qa.login(2);
-- Reproduce the original financial rewrite in an isolated rollback only.
select qa.legacy('ventas','9001','{"total":1,"subtotal":1,"descuento_pct":0}');
do $$begin if (select total from public.ventas where numero=9001)<>1 then raise exception 'Baseline reproduction failed';end if;end$$;
select qa.legacy('cierres_caja','qa-close','{"estado":"controlado","controlado_por":"Owner forged"}');
select qa.legacy('stock_sucursal','["QA","qa"]','{"cantidad":999}');
select qa.legacy('movimientos_caja','qa-transfer','{"monto":1}');
do $$begin
 if not exists(select 1 from public.cierres_caja where id='qa-close' and estado='controlado' and controlado_por='Owner forged') then raise exception 'Baseline closing reproduction failed';end if;
 if (select cantidad from public.stock_sucursal where id='["QA","qa"]') is distinct from 999 then raise exception 'Baseline stock reproduction failed';end if;
 if (select monto from public.movimientos_caja where id='qa-transfer') is distinct from 1 then raise exception 'Baseline financial rewrite reproduction failed';end if;
 raise notice 'PASS baseline: four original unauthorized writes reproduced';
end$$;
rollback;
