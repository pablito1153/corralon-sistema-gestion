-- R33 · el servidor asigna un número único por cuenta, ignora el ofrecido, no permite cambiarlo y no se repite.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
do $t$
declare n1 int;n2 int;n3 int;
begin
 insert into public.clientes(id,nombre,limite_credito) values('n1','Cliente N1',1000000),('n2','Cliente N2',1000000) on conflict(id) do nothing;
 insert into public.cuenta_corriente_movimientos(id,cliente_id,fecha,tipo,monto,comprobante,numero) values('["n1",1]','n1',current_date,'venta',100,'#1',99),('["n1",2]','n1',current_date,'pago',40,'R1',99),('["n2",1]','n2',current_date,'venta',70,'#2',null);
 select numero into n1 from public.cuenta_corriente_movimientos where id='["n1",1]';
 select numero into n2 from public.cuenta_corriente_movimientos where id='["n1",2]';
 select numero into n3 from public.cuenta_corriente_movimientos where id='["n2",1]';
 if n1<>1 or n2<>2 or n3<>1 then raise exception '[R33] numeración por cuenta incorrecta: % % %',n1,n2,n3;end if;
 begin
  update public.cuenta_corriente_movimientos set numero=7 where id='["n1",1]';
  raise exception '[R33] se permitió cambiar el número';
 exception when sqlstate '42501' then null;end;
 begin
  insert into public.cuenta_corriente_movimientos(id,cliente_id,fecha,tipo,monto,comprobante,numero) values('["n1",3]','n1',current_date,'venta',1,'#3',1);
  if (select numero from public.cuenta_corriente_movimientos where id='["n1",3]')<>3 then raise exception '[R33] el número ofrecido no se ignoró';end if;
 end;
end $t$;
rollback;
select 'p4-cc-numero: OK' as resultado;
