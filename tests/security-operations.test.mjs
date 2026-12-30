
import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
const {inferBusinessOperation}=createTsLoader()(root+'/packages/shared/src/business-operations.ts');
const change=rows=>({upsert:rows,delete:[]});
test('logística de venta cobrada no se confunde con un nuevo cobro',()=>{
 const old={numero:1,estado:'pagado',metadata:{}};const before={ventas:[old]};
 const op=inferBusinessOperation({ventas:change([{...old,metadata:{fechaDespacho:'hoy'}}]),entregas:change([{id:'ent'}])},before);
 assert.equal(op.name,'delivery.edit');
});
test('cobro, anulación, devolución y aprobación tienen operaciones diferentes',()=>{
 const cases=[
  [{ventas:change([{numero:1,estado:'pendiente_pago'}]),venta_pagos:change([{id:'pay'}])},{ventas:[{numero:1,estado:'esperando_cobro'}]},'sale.collect'],
  [{ventas:change([{numero:1,estado:'cancelado'}])},{ventas:[{numero:1,estado:'esperando_cobro'}]},'sale.cancel'],
  [{notas_credito:change([{id:'nc'}])},{},'sale.return'],
  [{cierres_caja:change([{id:'close',estado:'controlado'}])},{cierres_caja:[{id:'close',estado:'pendiente_control'}]},'cash.approve'],
 ];
 for(const [changes,before,expected]of cases)assert.equal(inferBusinessOperation(changes,before).name,expected);
});
test('verificación prevalece sobre actualización de recibos y caja',()=>{
 assert.equal(inferBusinessOperation({movimientos_caja:change([{id:'t',acreditacion:'acreditada'}]),pedido_venta_pagos:change([{id:'p'}]),caja_movimientos:change([{id:'m'}])},{movimientos_caja:[{id:'t',acreditacion:'pendiente'}]}).name,'transfer.verify');
});
test('primer pago y confirmación de pedido conservan una sola operación atómica',()=>{
 assert.equal(inferBusinessOperation({pedidos_venta:change([{numero:1,etapa:'solicitado'}]),pedido_venta_pagos:change([{id:'p'}]),ordenes_compra:change([{id:'oc'}])},{pedidos_venta:[{numero:1,etapa:'presupuesto'}]}).name,'order.confirm');
});
test('un cambio de inventario no cae en la API de edición de contactos',()=>{
 assert.equal(inferBusinessOperation({stock_sucursal:change([{id:'s',cantidad:90}])},{stock_sucursal:[{id:'s',cantidad:100}]}).name,'stock.adjust');
 assert.equal(inferBusinessOperation({clientes:change([{id:'c',nombre:'Cliente'}])},{}),null);
});
