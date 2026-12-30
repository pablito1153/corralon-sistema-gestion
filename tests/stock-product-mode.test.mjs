import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';
const {productHasFreeStock,productOrderOnly}=createTsLoader()(root+'/packages/shared/src/product-availability.ts');
test('con stock libre un artículo no es por pedido aunque conserve esa modalidad de reposición',()=>{
 const p={codigo:'P',porEncargo:true,stock:{a:3,b:-10}},s={sucursales:[{id:'a',activa:true},{id:'b',activa:true}],acopios:[]};
 assert.equal(productHasFreeStock(s,p),true);assert.equal(productOrderOnly(s,p),false);
 p.stock.a=0;assert.equal(productOrderOnly(s,p),true);p.porEncargo=false;assert.equal(productOrderOnly(s,p),false);
});
test('reservas de acopio, fracciones y sucursales inactivas se respetan al clasificar disponibilidad',()=>{
 const p={codigo:'P',porEncargo:true,stock:{a:3,b:10}},s={sucursales:[{id:'a',activa:true},{id:'b',activa:false}],acopios:[{sucursal:'a',materiales:[{codigo:'P',comprado:3,retirado:0}]}]};
 assert.equal(productOrderOnly(s,p),true);s.acopios[0].materiales[0].retirado=.01;assert.equal(productOrderOnly(s,p),false);
 s.acopios[0].materiales[0].retirado=0;s.sucursales[1].activa=true;assert.equal(productOrderOnly(s,p),false);
});
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
function seed(data){
 const t=data.tables;t.sucursales=[{id:'qa',nombre:'Central',activa:true},{id:'qb',nombre:'Depósito',activa:true}];t.categorias=[{nombre:'Materiales'}];
 t.clientes=[{id:'c',nombre:'Cliente QA',limite_credito:0}];
 t.productos=[{codigo:'ST',nombre:'Habitual de stock',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:false},{codigo:'RE',nombre:'Remanente disponible',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:true},{codigo:'PED',nombre:'Especial sin stock',categoria:'Materiales',unidad:'Unidad',costo:2000,estado:'activo',por_encargo:true}];
 t.stock_sucursal=t.productos.flatMap(p=>t.sucursales.map(b=>({id:JSON.stringify([p.codigo,b.id]),producto_codigo:p.codigo,sucursal:b.id,cantidad:b.id==='qa'?(p.codigo==='ST'?5:p.codigo==='RE'?2:0):0})));
 t.proveedores=[{id:'pr',nombre:'Proveedor QA',modalidades:['Cuenta corriente']}];
 t.producto_proveedores=t.productos.map(p=>({id:JSON.stringify([p.codigo,0]),producto_codigo:p.codigo,orden:0,proveedor_id:'pr',principal:true,costo:p.costo}));
 t.listas_precios=[{id:'pos',nombre:'Mostrador',margen_pct:20,overrides:{}},{id:'pedidos',nombre:'Pedidos',margen_pct:70,overrides:{}}];
 t.cajas=['pos','pedidos'].map(canal=>({id:JSON.stringify([canal,'qa']),canal,sucursal:'qa',abierta:true,monto_inicial:0,fecha_apertura:today()}));
}
test('inventario no etiqueta stock como por pedido y sus filtros y precios usan el canal correcto',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('#inv-vista-detallada');const row=h.$('.inv-ver[data-codigo="RE"]').closest('tr');assert.equal(row.querySelector('.inv-order-note'),null);
 assert.doesNotMatch(row.querySelector('.inv-prices-cell').textContent,/Pedidos/);assert.match(row.querySelector('.inv-prices-cell').textContent,/Mostrador/);
 await h.change('#inv-disp','encargo');assert.equal(document.querySelectorAll('.inv-ver').length,1);assert.ok(document.querySelector('.inv-ver[data-codigo="PED"]'));
 await h.change('#inv-disp','stock');assert.equal(document.querySelectorAll('.inv-ver').length,2);
 assert.equal(h.commits.length,0);
},seed));
test('Punto de venta incluye remanentes y Ventas por pedidos solo muestra encargos sin stock',()=>withSystem(async h=>{
 await h.nav('pos');assert.ok(document.querySelector('.product-pick[data-codigo="ST"]'));assert.ok(document.querySelector('.product-pick[data-codigo="RE"]'));assert.equal(document.querySelector('.product-pick[data-codigo="PED"]'),null);
 await h.nav('pedidos');await h.click('[data-pvtab="nuevo"]');assert.equal(document.querySelectorAll('.pv-pick').length,1);assert.ok(document.querySelector('.pv-pick[data-codigo="PED"]'));
},seed));
test('vender todo el remanente usa el precio de mostrador y descuenta stock sin generar OC ni avisos al proveedor',()=>withSystem(async h=>{
 await h.nav('pos');await h.change('#pos-cliente','c');await h.click('.product-pick[data-codigo="RE"]');await h.change('.pos-qty','2');await h.click('#pos-submit');
 assert.equal(h.data.tables.venta_items[0].precio,1200);assert.equal(h.data.tables.venta_items[0].metadata.ventaStock,true);
 await h.nav('caja');await h.click('.caja-ver');assert.doesNotMatch(h.$('#modal-body').textContent,/Por encargo/);await h.click('#cobro-confirmar');
 assert.equal(h.data.tables.stock_sucursal.find(r=>r.producto_codigo==='RE'&&r.sucursal==='qa').cantidad,0);
 await h.nav('entregas');await h.click('.entrega-ya');assert.equal(h.commits.at(-1).operation,'delivery.edit');
 assert.equal(h.data.tables.stock_sucursal.find(r=>r.producto_codigo==='RE'&&r.sucursal==='qa').cantidad,0);
 assert.equal(h.data.tables.ordenes_compra.length,0);assert.equal(h.data.tables.notificaciones.filter(n=>n.metadata.tipo==='pedido_proveedor').length,0);
 await h.reload();await h.nav('caja');await h.change('#caja-filtro','todos');await h.click('.caja-ver');assert.doesNotMatch(h.$('#modal-body').textContent,/Por encargo/);
},seed));
test('el remanente no permite comprar de más en mostrador para convertir el faltante en pedido al proveedor',()=>withSystem(async h=>{
 // Retiro inmediato sin stock: Punto de venta ni siquiera emite el ticket.
 await h.nav('pos');await h.change('#pos-cliente','c');await h.click('.product-pick[data-codigo="RE"]');await h.change('.pos-qty','3');await h.click('#pos-submit');
 assert.match(document.body.textContent,/retiro inmediato/);assert.equal(h.data.tables.ventas.length,0);
 assert.equal(h.data.tables.movimientos_caja.length,0);assert.equal(h.data.tables.ordenes_compra.length,0);
 assert.equal(h.data.tables.stock_sucursal.find(r=>r.producto_codigo==='RE'&&r.sucursal==='qa').cantidad,2);
},seed));
test('un ingreso de stock mientras se arma un pedido bloquea confirmarlo por ese circuito',()=>withSystem(async h=>{
 await h.nav('pedidos');await h.click('[data-pvtab="nuevo"]');await h.change('#pv-cliente','c');await h.click('.pv-pick[data-codigo="PED"]');await h.change('input[name="pv-entrega"][value="retiro"]','retiro');
 await h.nav('inventario');await h.click('.inv-ver[data-codigo="PED"]');await h.click('#inv-mov-ingreso');h.$('#mov-cant').value='3';h.$('#mov-obs').value='Ingreso de mercadería de prueba';await h.click('#mov-confirmar');
 await h.nav('pedidos');assert.equal(document.querySelector('.pv-pick[data-codigo="PED"]'),null);const writes=h.commits.length;await h.click('#pv-confirmar');
 assert.match(document.body.textContent,/artículos con stock.*Punto de venta/);assert.equal(h.commits.length,writes);assert.equal(h.data.tables.pedidos_venta.length,0);
},seed));
test('agotarse un producto habitual no lo convierte en un artículo por pedido',()=>withSystem(async h=>{
 await h.nav('pos');assert.ok(document.querySelector('.product-pick[data-codigo="ST"]'));await h.nav('pedidos');await h.click('[data-pvtab="nuevo"]');assert.equal(document.querySelector('.pv-pick[data-codigo="ST"]'),null);
},data=>{seed(data);data.tables.stock_sucursal.find(r=>r.producto_codigo==='ST'&&r.sucursal==='qa').cantidad=0;}));
test('stock disponible en otro depósito evita volver a ofrecerlo como pedido al proveedor',()=>withSystem(async h=>{
 await h.nav('pedidos');await h.click('[data-pvtab="nuevo"]');assert.equal(document.querySelector('.pv-pick[data-codigo="PED"]'),null);
 await h.nav('pos');assert.ok(document.querySelector('.product-pick[data-codigo="PED"]'));
},data=>{seed(data);data.tables.stock_sucursal.find(r=>r.producto_codigo==='PED'&&r.sucursal==='qb').cantidad=5;}));
test('un pedido confirmado anteriormente conserva el uso de su remanente y pide solo lo faltante',()=>withSystem(async h=>{
 await h.nav('pedidos');await h.click('.pv-abrir');await h.click('#pv-cobrar-sena');h.enter('.ep-monto','50');await h.click('#pg-ok');
 assert.equal(h.data.tables.orden_compra_items[0].cantidad,2);assert.equal(h.data.tables.orden_compra_items[0].nombre,'Remanente disponible');
 assert.equal(h.data.tables.stock_sucursal.find(r=>r.producto_codigo==='RE'&&r.sucursal==='qa').cantidad,0);
},data=>{
 seed(data);data.tables.stock_sucursal.find(r=>r.producto_codigo==='RE'&&r.sucursal==='qa').cantidad=1;
 data.tables.pedidos_venta=[{numero:41,etapa:'solicitado',cliente_id:'c',vendedor:'Propietario QA',sucursal:'qa',sucursal_entrega:'qa',subtotal:5100,total:5100,descuento:0,fecha:today(),entrega:{tipo:'retiro'},historial:[]}];
 data.tables.pedido_venta_items=[{id:'[41,0]',pedido_numero:41,codigo:'RE',nombre:'Remanente disponible',cantidad:3,precio:1700,costo:1000,orden:0}];
}));
