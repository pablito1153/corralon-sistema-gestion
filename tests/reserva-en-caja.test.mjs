import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';

// 23/12/2026: enviar el ticket a Caja reserva el stock; cobrar lo descuenta; cancelar lo libera.
const {ticketReservations,reservedByTickets}=createTsLoader()(root+'/packages/shared/src/reserved-stock.ts');
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const ayer=()=>{const d=new Date();d.setDate(d.getDate()-1);return iso(d);};
function base(data,stock=10){
 const t=data.tables;
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 t.zonas_entrega=[{id:'z1',nombre:'Centro',rural:false,flete_fijo:0,km_default:0}];
 t.clientes=[{id:'cliente',nombre:'Cliente QA',direccion:'Calle QA 100',localidad:'Villa QA',telefono:'3850000000',zona_id:'z1',limite_credito:0}];
 t.productos=[{codigo:'P',nombre:'Cemento QA',categoria:'Materiales',unidad:'Bolsa',costo:100,estado:'activo',por_encargo:false,metadata:{ivaPct:21}}];
 t.stock_sucursal=[{id:'["P","qa"]',producto_codigo:'P',sucursal:'qa',cantidad:stock}];
 t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,usuario:'Cajera QA',turno:'mañana',fecha_apertura:iso(new Date()),hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
}
function venta(data,numero,cantidad,{modalidad='retiro',fecha=iso(new Date()),retira}={}){
 data.tables.ventas.push({numero,cliente_id:'cliente',vendedor:'Propietario QA',sucursal:'qa',subtotal:100*cantidad,descuento:0,total:100*cantidad,descuento_pct:0,estado:'esperando_cobro',condicion:'contado',modalidad,fecha,hora:'10:00',
  entrega:modalidad==='reparto'?{tipo:'envio',direccion:'Calle QA 100',zonaId:'z1',costoEnvio:0}:{tipo:'retiro'},metadata:{}});
 data.tables.venta_items.push({id:JSON.stringify([numero,0]),venta_numero:numero,codigo:'P',nombre:'Cemento QA',cantidad,precio:100,costo:100,orden:0,metadata:{ventaStock:true,...(retira===undefined?{}:{retira})}});
}
const stock=h=>h.data.tables.stock_sucursal[0].cantidad;
const abrir=(h,numero)=>{const b=[...document.querySelectorAll('.caja-ver')].find(x=>x.closest('tr,.kanban-card,.card')?.textContent.includes('#'+numero));assert.ok(b,'ticket #'+numero);return b.onclick.call(b,{target:b,preventDefault(){},stopPropagation(){}});};

test('la reserva sale de los tickets sin cobrar, con prioridad para el que se envió primero y combos por componente',()=>{
 const ix=ticketReservations([
  {numero:1,estado:'esperando_cobro',sucursal:'qa',items:[{codigo:'P',cantidad:2},{esCombo:true,cantidad:3,componentes:[{codigo:'P',cantidad:2},{codigo:'Q',cantidad:.5}]}]},
  {numero:2,estado:'esperando_cobro',sucursal:'qa',items:[{codigo:'P',cantidad:4}]},
  {numero:3,estado:'pagado',sucursal:'qa',items:[{codigo:'P',cantidad:50}]},{numero:4,estado:'cancelado',sucursal:'qa',items:[{codigo:'P',cantidad:50}]},
  {numero:5,estado:'esperando_cobro',sucursal:'otra',items:[{codigo:'P',cantidad:7}]}]);
 assert.equal(reservedByTickets(ix,'P','qa'),12);assert.equal(reservedByTickets(ix,'Q','qa'),1.5);
 assert.equal(reservedByTickets(ix,'P','qa',2),8);assert.equal(reservedByTickets(ix,'P','qa',1),0);
 assert.equal(reservedByTickets(ix,'P','otra'),7);assert.equal(reservedByTickets(ix,'P','nada'),0);
});

test('enviar a Caja reserva: el disponible baja, el stock no; al cobrar se descuenta y lo pendiente se ve como cobrado sin entregar',()=>withSystem(async h=>{
 await h.nav('pos');await h.change('#pos-cliente','cliente');for(let i=0;i<4;i++)await h.click('.product-pick[data-codigo="P"]');
 await h.click('#pos-submit');assert.equal(h.data.tables.ventas[0].estado,'esperando_cobro');assert.equal(stock(h),10);assert.equal(h.data.tables.movimientos_stock.length,0);
 await h.nav('pos');assert.match(h.$('.product-pick[data-codigo="P"]').textContent,/Stock 6/);
 await h.nav('caja');await h.click('.caja-ver');await h.click('#cobro-confirmar');
 assert.equal(stock(h),6);const m=h.data.tables.movimientos_stock;assert.deepEqual(m.map(x=>[x.tipo,x.cantidad]),[['egreso',4]]);
 assert.equal(h.data.tables.entregas[0].metadata.reservado,undefined);
 await h.nav('pos');assert.match(h.$('.product-pick[data-codigo="P"]').textContent,/Stock 6/);
 await h.nav('inventario');await h.click('.inv-ver');assert.match(h.$('#inv-sin-entregar').textContent,/Sucursal QA: 4/);
 await h.nav('entregas');await h.click('.entrega-parcial');h.$('.parcial-cant[data-idx="0"]').value='3';await h.click('#parcial-ok');
 assert.equal(stock(h),6);assert.equal(h.data.tables.movimientos_stock.length,1);
 await h.nav('inventario');await h.click('.inv-ver');assert.match(h.$('#inv-sin-entregar').textContent,/Sucursal QA: 1/);
 await h.nav('entregas');await h.click('.entrega-ya');assert.equal(h.data.tables.entregas[0].estado,'entregado');assert.equal(stock(h),6);
 await h.nav('inventario');await h.click('.inv-ver');assert.equal(document.querySelector('#inv-sin-entregar'),null);
},base));

test('con dos tickets por la última unidad cobra el primero; el segundo avisa que falta stock',()=>withSystem(async h=>{
 await h.nav('caja');await abrir(h,2);await h.click('#cobro-confirmar');
 assert.equal(h.data.tables.ventas[1].estado,'esperando_cobro');assert.equal(stock(h),1);
 h.$('#modal-close').click();await h.nav('caja');await abrir(h,1);await h.click('#cobro-confirmar');
 assert.equal(h.data.tables.ventas[0].estado,'pagado');assert.equal(stock(h),0);
},data=>{base(data,1);venta(data,1,1);venta(data,2,1);}));

test('Caja avisa los pedidos de días anteriores que siguen reservando stock',()=>withSystem(async h=>{
 await h.nav('caja');const aviso=h.$('#caja-reservas-viejas').textContent;assert.match(aviso,/1 pedido de un día anterior/);assert.match(aviso,/#1/);assert.doesNotMatch(aviso,/#2/);
},data=>{base(data);venta(data,1,2,{fecha:ayer()});venta(data,2,2);}));

test('sin pedidos viejos no hay aviso',()=>withSystem(async h=>{await h.nav('caja');assert.equal(document.querySelector('#caja-reservas-viejas'),null);},data=>{base(data);venta(data,1,2);}));

test('un reparto cobrado sin stock suficiente descuenta lo libre y no toma lo que reservó otro ticket',()=>withSystem(async h=>{
 await h.nav('caja');await abrir(h,2);await h.click('#cobro-confirmar');
 const e=h.data.tables.entregas[0];assert.equal(h.data.tables.ventas[1].estado,'pagado');assert.deepEqual(e.metadata.faltantes,{P:3});assert.equal(stock(h),6);
},data=>{base(data);venta(data,1,6);venta(data,2,7,{modalidad:'reparto'});}));

test('lo cobrado con la regla anterior sigue reservado y se descuenta recién al retirar',()=>withSystem(async h=>{
 await h.nav('pos');assert.match(h.$('.product-pick[data-codigo="P"]').textContent,/Stock 7/);
 await h.nav('entregas');await h.click('.entrega-ya');assert.equal(h.commits.at(-1).operation,'delivery.stock');assert.equal(stock(h),7);
},data=>{base(data);venta(data,1,3);data.tables.ventas[0].estado='pagado';
 data.tables.entregas.push({id:'vieja',pedido_numero:1,cliente_id:'cliente',sucursal:'qa',direccion:'Retira en galpón',fecha_prevista:iso(new Date()),estado:'listo_despacho',historial:[],metadata:{tipo:'inmediata',despacho:'galpon',reservado:{P:3},cobrado:true}});
 data.tables.entrega_items.push({id:'["vieja",0]',entrega_id:'vieja',orden:0,codigo:'P',nombre:'Cemento QA',cantidad:3,precio:100,costo:100});}));
