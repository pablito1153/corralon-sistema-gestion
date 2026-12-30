-- 23/12/2026 · Cargar una compra actualiza el costo final y deja fijo el precio de venta. Base descartable; todo se revierte.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
begin;
create or replace function pg_temp.up(rows jsonb) returns jsonb language sql as $$select jsonb_build_object('upsert',rows,'delete','[]'::jsonb)$$;
create or replace function pg_temp.compra(n integer,unit numeric,qty numeric,iva numeric,extra jsonb default '{}') returns jsonb language sql as $$
 select jsonb_build_object(
 'ordenes_compra',pg_temp.up(jsonb_build_array(jsonb_build_object('id','cc-'||n,'numero',990100+n,'proveedor_id','cc-prov','sucursal','qa','fecha',current_date,'estado','enviada','usuario','QA','observaciones','','factura_id','cc-f'||n,'pago','{"modalidad":"Cuenta corriente","plazoDias":15,"ivaBoleta":true}'::jsonb||jsonb_build_object('ivaPct',iva)||extra))),
 'orden_compra_items',pg_temp.up((select jsonb_agg(jsonb_build_object('id',jsonb_build_array('cc-'||n,o)::text,'orden_compra_id','cc-'||n,'orden',o,'codigo',c,'nombre',c,'cantidad',qty,'cantidad_recibida',0,'costo_unitario',unit,'metadata',jsonb_build_object('ivaPct',iva))) from (values(0,'CC1'),(1,'CC2')) v(o,c))),
 'movimientos_proveedor',pg_temp.up(jsonb_build_array(jsonb_build_object('id','cc-f'||n,'proveedor_id','cc-prov','tipo','factura','fecha',current_date,'comprobante','OC-'||(990100+n),'neto',unit*qty*2,'iva',round(unit*qty*2*iva/100,2),'total',round(unit*qty*2*(1+iva/100),2),'vencimiento',current_date+15,'oc_id','cc-'||n,'provisoria',true,'detalle','x','usuario','QA','metadata',jsonb_build_object('ivaPct',iva,'importeIva21',case when iva=21 then round(unit*qty*2*0.21,2) else 0 end,'importeIva105',0)))))
$$;
create or replace function pg_temp.price(code text,channel text) returns numeric language sql as $$select business_internal.product_price(p,channel) from public.productos p where codigo=code$$;
create or replace function pg_temp.eq(got anyelement,want anyelement,label text) returns void language plpgsql as $$begin if got is distinct from want then raise exception '[%] % <> %',label,got,want;end if;end$$;
create or replace function pg_temp.flete(c jsonb,vat numeric) returns jsonb language sql as $$
 select jsonb_set(c,'{movimientos_proveedor,upsert,0}',f||jsonb_build_object('neto',(f->>'neto')::numeric+2000,'iva',(f->>'iva')::numeric+20*vat,'total',(f->>'total')::numeric+2000+20*vat,
  'metadata',(f->'metadata')||jsonb_build_object('importeIva21',(f->'metadata'->>'importeIva21')::numeric+20*vat,'flete',jsonb_build_object('neto',2000,'ivaPct',vat,'iva',20*vat)))) from (select c->'movimientos_proveedor'->'upsert'->0 f) x$$;
do $t$
declare r jsonb;pos0 numeric;ped0 numeric;hist integer;
begin
 perform pg_temp.logout();
 insert into public.proveedores(id,nombre) values('cc-prov','Proveedor QA');insert into public.categorias(nombre) values('Prueba') on conflict do nothing;
 insert into public.productos(codigo,nombre,categoria,unidad,costo,estado,publicado,por_encargo,margen_pct,metadata) values
  ('CC1','Con costo','Prueba','Unidad',1000,'activo',false,false,50,'{"ivaPct":21}'),('CC2','Sin costo','Prueba','Unidad',0,'activo',false,false,50,'{"ivaPct":21}');
 insert into public.producto_proveedores(id,producto_codigo,proveedor_id,costo,principal,orden) values('["CC1",0]','CC1','cc-prov',1000,true,0);
 pos0=pg_temp.price('CC1','pos');ped0=pg_temp.price('CC1','pedidos');perform pg_temp.eq(pos0,1500::numeric,'automático inicial');
 -- 1) Costo final = 1.200 + 21% + flete 100 (2.000 entre 20 unidades).
 r=pg_temp.expect_ok(1,'purchase.edit',pg_temp.compra(1,1200,10,21,'{"flete":2000}'),'{"__delta":true}','compra');
 perform pg_temp.eq((select costo from public.productos where codigo='CC1'),1552::numeric,'costo final');
 perform pg_temp.eq((select costo from public.producto_proveedores where producto_codigo='CC1'),1552::numeric,'costo del proveedor');
 perform pg_temp.eq(pg_temp.price('CC1','pos'),pos0,'precio mostrador fijo');perform pg_temp.eq(pg_temp.price('CC1','pedidos'),ped0,'precio pedidos fijo');
 perform pg_temp.eq((select metadata->'costoDetalle'->>'costoAnterior' from public.productos where codigo='CC1')::numeric,1000::numeric,'costoAnterior');
 perform pg_temp.eq((select metadata->>'ivaPct' from public.productos where codigo='CC1'),'21','el IVA de venta no cambia');
 perform pg_temp.eq(pg_temp.price('CC2','pos'),2330::numeric,'primer costo: precio automático');
 perform pg_temp.eq((select count(*)::int from public.historial_precios where metadata->>'origen'='Compra OC-990101'),1,'historial');
 if r->'delta'->'tables'->'productos' is null or r->'delta'->'tables'->'listas_precios' is null then raise exception '[sincronización] %',r;end if;
 -- 2) Corregir el IVA de la boleta corrige el costo.
 perform pg_temp.expect_ok(1,'provider.record',jsonb_build_object('movimientos_proveedor',pg_temp.up(jsonb_build_array((select to_jsonb(m)-'row_revision' from public.movimientos_proveedor m where id='cc-f1')||'{"iva":0,"total":24000,"metadata":{"ivaPct":0,"importeIva21":0,"importeIva105":0}}'))),'{}','IVA corregido');
 perform pg_temp.eq((select costo from public.productos where codigo='CC1'),1300::numeric,'costo con IVA corregido');perform pg_temp.eq(pg_temp.price('CC1','pos'),pos0,'precio fijo tras el IVA');
 -- 3) Otra compra pisa el costo; cancelarla vuelve al anterior.
 perform pg_temp.expect_ok(1,'purchase.edit',pg_temp.compra(2,2000,5,0,'{"fleteModo":"pct","fletePct":10}'),'{}','segunda compra');
 perform pg_temp.eq((select costo from public.productos where codigo='CC1'),2200::numeric,'flete en porcentaje');
 perform pg_temp.expect_ok(1,'purchase.edit',jsonb_build_object('ordenes_compra',pg_temp.up(jsonb_build_array((select to_jsonb(o)-'row_revision'||'{"estado":"cancelada"}' from public.ordenes_compra o where id='cc-2'))),
  'movimientos_proveedor',pg_temp.up(jsonb_build_array(jsonb_build_object('id','cc-nc','proveedor_id','cc-prov','tipo','nota_credito','fecha',current_date,'comprobante','NC','total',20000,'oc_id','cc-2','detalle','Cancelación','usuario','QA')))),'{}','cancelar');
 perform pg_temp.eq((select costo from public.productos where codigo='CC1'),1300::numeric,'vuelve el costo anterior');perform pg_temp.eq((select metadata->'costoDetalle'->>'ocId' from public.productos where codigo='CC1'),'cc-1','desglose anterior');
 perform pg_temp.eq(pg_temp.price('CC1','pos'),pos0,'precio fijo tras cancelar');
 -- 4) El navegador no puede colar costos ni precios dentro de una compra.
 perform pg_temp.expect_denied(1,'purchase.edit',pg_temp.compra(3,10,1,0)||jsonb_build_object('listas_precios',pg_temp.up(jsonb_build_array((select to_jsonb(l)-'row_revision' from public.listas_precios l where id='pos')))),'{}','42501','%no modifica listas_precios%','precios dentro de la compra');
 -- 5) Editar una compra existente o un costo 0 no toca nada.
 select count(*) into hist from public.historial_precios;
 perform pg_temp.expect_ok(1,'purchase.edit',jsonb_build_object('ordenes_compra',pg_temp.up(jsonb_build_array((select to_jsonb(o)-'row_revision'||'{"observaciones":"nota"}' from public.ordenes_compra o where id='cc-1')))),'{}','editar');
 perform pg_temp.expect_ok(1,'purchase.edit',pg_temp.compra(4,0,1,0),'{}','bonificado');
 perform pg_temp.eq((select costo from public.productos where codigo='CC1'),1300::numeric,'costo intacto');perform pg_temp.eq((select count(*)::int from public.historial_precios),hist,'sin historial de más');
 -- 6) 24/12/2026 · Flete en la boleta con IVA: 100 por unidad + 21% = 121. Se puede corregir a «sin IVA» y a «aparte» mientras está a confirmar.
 perform pg_temp.expect_ok(1,'purchase.edit',pg_temp.flete(pg_temp.compra(5,1200,10,21,'{"flete":2000,"fleteEn":"boleta","fleteIvaPct":21}'),21),'{}','flete en la boleta');
 perform pg_temp.eq((select costo from public.productos where codigo='CC1'),1573::numeric,'costo con flete e IVA');
 perform pg_temp.eq((select total from public.movimientos_proveedor where id='cc-f5'),31460::numeric,'la deuda incluye el flete');
 perform pg_temp.expect_ok(1,'purchase.edit',jsonb_build_object('ordenes_compra',pg_temp.up(jsonb_build_array((select (to_jsonb(o)-'row_revision')||jsonb_build_object('pago',o.pago||'{"fleteIvaPct":0}') from public.ordenes_compra o where id='cc-5'))),
  'movimientos_proveedor',pg_temp.up(jsonb_build_array((select (to_jsonb(m)-'row_revision')||'{"neto":26000,"iva":5040,"total":31040,"metadata":{"ivaPct":21,"importeIva21":5040,"importeIva105":0,"flete":{"neto":2000,"ivaPct":0,"iva":0}}}' from public.movimientos_proveedor m where id='cc-f5')))),'{}','flete sin IVA');
 perform pg_temp.eq((select costo from public.productos where codigo='CC1'),1552::numeric,'costo con flete sin IVA');
 perform pg_temp.eq((select costo from public.producto_proveedores where producto_codigo='CC1'),1552::numeric,'costo del proveedor con flete');
 perform pg_temp.eq((select metadata->'costoDetalle'->>'costoFlete' from public.productos where codigo='CC1')::numeric,100::numeric,'desglose del flete');
 perform pg_temp.expect_ok(1,'purchase.edit',jsonb_build_object('ordenes_compra',pg_temp.up(jsonb_build_array((select (to_jsonb(o)-'row_revision')||jsonb_build_object('pago',o.pago-'fleteEn'-'fleteIvaPct') from public.ordenes_compra o where id='cc-5'))),
  'movimientos_proveedor',pg_temp.up(jsonb_build_array((select (to_jsonb(m)-'row_revision')||'{"neto":24000,"iva":5040,"total":29040,"metadata":{"ivaPct":21,"importeIva21":5040,"importeIva105":0}}' from public.movimientos_proveedor m where id='cc-f5')))),'{}','flete aparte');
 perform pg_temp.eq((select costo from public.productos where codigo='CC1'),1552::numeric,'aparte: mismo costo, menos deuda');
end $t$;
rollback;
select 'costo-compras: OK' as resultado;
