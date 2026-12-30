import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';
function seed(data, tipo='retiro'){
 const t=data.tables;
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true},{id:'otra',nombre:'Otra sucursal',activa:true}];
 t.clientes=[{id:'cliente',nombre:'Cliente QA',limite_credito:0}];
 t.productos=[{codigo:'QA',nombre:'Material QA',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:true}];
 t.stock_sucursal=[{id:'["QA","qa"]',producto_codigo:'QA',sucursal:'qa',cantidad:2},{id:'["QA","otra"]',producto_codigo:'QA',sucursal:'otra',cantidad:30}];
 t.pedidos_venta=[{numero:41,etapa:'recibido',cliente_id:'cliente',sucursal:'otra',sucursal_entrega:'qa',fecha:'2026-10-15',vendedor:'Propietario QA',subtotal:10000,total:10000,descuento:0,flete_monto:0,entrega:{tipo,direccion:'Domicilio QA'},historial:[{etapa:'solicitado',fecha:'15/10/2026'},{etapa:'recibido',fecha:'15/10/2026'}],encargo:{ocIds:['oc']}}];
 t.pedido_venta_items=[{id:'item',pedido_numero:41,orden:0,codigo:'QA',nombre:'Material QA',cantidad:10,precio:1000,costo:500}];
 t.pedido_venta_pagos=[{id:'pago',pedido_numero:41,orden:0,fecha:'2026-10-15',monto:3000,medio:'Efectivo',tipo:'seña',usuario:'Propietario QA'}];
 t.proveedores=[{id:'prov',nombre:'Proveedor QA',activo:true}];
 t.ordenes_compra=[{id:'oc',numero:5,proveedor_id:'prov',sucursal:'qa',estado:'recibida',pedido_numero:41,fecha:'2026-10-15'}];
 t.orden_compra_items=[{id:'["oc",0]',orden_compra_id:'oc',orden:0,codigo:'QA',nombre:'Material QA',cantidad:7,cantidad_recibida:7,costo_unitario:500}];
 t.movimientos_stock=[{id:'remanente',codigo:'QA',sucursal:'qa',tipo:'egreso',cantidad:3,observacion:'Pedido PV-41 (stock remanente por encargo)',fecha:'2026-10-15'}];
}
async function open(h){await h.nav('pedidos');await h.change('#pv-filtro','todos');await h.click('.pv-abrir');}
const stock=h=>h.data.tables.stock_sucursal.find(s=>s.sucursal==='qa').cantidad;
for(const tipo of ['retiro','envio'])test('pedido con '+tipo+' pasa a acopio sin duplicar saldo y reserva el stock asignado',()=>withSystem(async h=>{
 await open(h);const stale=h.$('#pv-acopio'),before=structuredClone(h.data.tables.pedido_venta_pagos);
 await h.click(stale);
 const ac=h.data.tables.acopios[0],pv=h.data.tables.pedidos_venta[0];
 assert.ok(ac,document.body.textContent);assert.equal(ac.pedido_venta_numero,41);assert.equal(ac.total_venta,10000);assert.equal(ac.sucursal,'qa');assert.equal(pv.metadata.acopioId,ac.id);assert.equal(pv.entrega.tipo,'acopio');assert.equal(pv.etapa,'entregado');
 assert.deepEqual(h.data.tables.pedido_venta_pagos,before);assert.equal(h.data.tables.acopio_pagos.length,0);assert.equal(h.data.tables.movimientos_caja.length,0);assert.equal(h.data.tables.cuenta_corriente_movimientos.length,0);assert.equal(h.data.tables.entregas.length,0);
 assert.equal(stock(h),12);assert.equal(h.data.tables.stock_sucursal.find(s=>s.sucursal==='otra').cantidad,30);assert.equal(h.data.tables.acopio_materiales[0].comprado,10);assert.match(h.$('.modal').textContent,/7.000/);
 const count=h.commits.length;await h.click(stale);assert.equal(h.commits.length,count);assert.equal(stock(h),12);assert.equal(h.data.tables.acopios.length,1);
 await h.reload();await h.nav('pedidos');await h.change('#pv-filtro','todos');await h.click('.pv-abrir');assert.match(h.$('.modal').textContent,/En acopio/);assert.equal(document.getElementById('pv-acopio'),null);await h.click('#pv-ver-acopio');
 await h.click([...document.querySelectorAll('.modal button')].find(e=>e.textContent.includes('Registrar retiro')));h.$('.ret-cant').value='4';await h.click('#ret-confirmar');
 assert.equal(stock(h),8);assert.equal(h.data.tables.acopio_materiales[0].retirado,4);assert.equal(h.data.tables.entregas.length,1);assert.equal(h.data.tables.entregas[0].acopio_id,ac.id);
},data=>seed(data,tipo)));
test('acopio elegido originalmente conserva el físico sin reingresar stock',()=>withSystem(async h=>{
 await open(h);await h.click('#pv-acopio');assert.equal(h.data.tables.acopios.length,1);assert.equal(stock(h),12);assert.equal(h.data.tables.movimientos_stock.length,0);
},data=>{seed(data,'acopio');data.tables.stock_sucursal[0].cantidad=12;data.tables.movimientos_stock=[];}));
test('cancelar el pase con saldo no modifica stock ni persiste cambios',()=>withSystem(async h=>{
 await open(h);globalThis.confirm=()=>false;await h.click('#pv-acopio');assert.equal(h.commits.length,0);assert.equal(stock(h),2);assert.equal(h.data.tables.acopios.length,0);
},seed));
for(const caso of ['oc pendiente','oc ausente','producto ausente','stock reservado','despachado','presupuesto','solicitado','cancelado'])test('bloquea pase inválido: '+caso,()=>withSystem(async h=>{
 await open(h);if(document.getElementById('pv-acopio'))await h.click('#pv-acopio');assert.equal(h.commits.length,0);assert.equal(h.data.tables.acopios.length,caso==='stock reservado'?1:0);
},data=>{seed(data);const t=data.tables;if(caso==='oc pendiente'){t.ordenes_compra[0].estado='enviada';t.orden_compra_items[0].cantidad_recibida=2;}if(caso==='oc ausente')t.ordenes_compra=[];if(caso==='producto ausente')t.productos=[];if(caso==='despachado')t.pedidos_venta[0].metadata={entregaId:'despacho'};if(['presupuesto','solicitado','cancelado'].includes(caso))t.pedidos_venta[0].etapa=caso;if(caso==='stock reservado'){t.acopios=[{id:'ajeno',cliente_id:'cliente',sucursal:'qa',fecha:'2026-10-15',total_venta:0,historial:[]}];t.acopio_materiales=[{id:'ajeno-item',acopio_id:'ajeno',orden:0,codigo:'QA',nombre:'Material QA',comprado:3,retirado:0}];}}));

test('el saldo del acopio se cobra una sola vez en caja de pedidos y no genera cuenta corriente',()=>withSystem(async h=>{
 await open(h);await h.click('#pv-acopio');await h.click([...document.querySelectorAll('.modal button')].find(e=>e.textContent.includes('Registrar pago')));h.enter('.ep-monto','7000');await h.click('#pg-ok');
 assert.equal(h.data.tables.pedido_venta_pagos.reduce((s,p)=>s+p.monto,0),10000);assert.equal(h.data.tables.acopio_pagos.length,0);assert.equal(h.data.tables.movimientos_caja.length,1);assert.equal(h.data.tables.movimientos_caja[0].monto,7000);assert.equal(h.data.tables.movimientos_caja[0].canal,'pedidos');assert.equal(h.data.tables.movimientos_caja[0].sucursal,'otra');assert.equal(h.data.tables.cuenta_corriente_movimientos.length,0);assert.equal(stock(h),12);
 await h.reload();await h.nav('acopios');assert.doesNotMatch(h.$('#content').textContent,/Saldo pendiente/);
},data=>{seed(data);data.tables.cajas=[{id:'pedidos:otra',canal:'pedidos',sucursal:'otra',abierta:true,fecha_apertura:'2026-10-15',monto_inicial:0}];}));
test('la recepción de una OC corresponde al pedido vinculado aunque coincida el número de mostrador',()=>withSystem(async h=>{
 await h.nav('compras');await h.click([...document.querySelectorAll('#content button')].find(e=>e.textContent==='Ver'));await h.click([...document.querySelectorAll('.modal button')].find(e=>e.textContent.includes('Registrar recepción')));await h.click('#oc-confirmar-recepcion');
 assert.equal(h.data.tables.pedidos_venta[0].etapa,'recibido');assert.equal(stock(h),2);
 await open(h);await h.click('#pv-acopio');assert.equal(h.data.tables.acopios.length,1);assert.equal(stock(h),12);
},data=>{seed(data);data.tables.pedidos_venta[0].etapa='solicitado';data.tables.ordenes_compra[0].estado='enviada';data.tables.orden_compra_items[0].cantidad_recibida=0;data.tables.ventas=[{numero:41,cliente_id:'cliente',sucursal:'qa',fecha:'2026-10-15',total:0,entrega:{tipo:'acopio'},historial:[]}];}));
