import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// 18/12/2026 · Punto de venta: elegir la forma de pago para presupuestar (con tarjeta el precio cambia).
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
function base(data){
  const t=data.tables;
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  t.clientes=[{id:'cliente',nombre:'Cliente QA',numero:1,limite_credito:0}];
  t.productos=[{codigo:'P',nombre:'Cemento QA',categoria:'Materiales',unidad:'Bolsa',costo:1000,estado:'activo',por_encargo:false,metadata:{ivaPct:21}}];
  t.stock_sucursal=[{id:'["P","qa"]',producto_codigo:'P',sucursal:'qa',cantidad:20}];
  t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,usuario:'Cajera QA',turno:'mañana',fecha_apertura:iso(new Date()),hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
  t.configuracion_empresa[0].tarjetas=[{id:'visa3',tarjeta:'Visa',tipo:'Crédito',cuotas:3,recargoPct:10}];
}
const carrito=async h=>{
  await h.nav('pos');await h.change('#pos-cliente','cliente');
  await h.click('.product-pick[data-codigo="P"]');
  await h.change('#pos-fp-medio','Tarjeta');
};

test('con tarjeta se ve el recargo, el total y las cuotas; el presupuesto lo lleva en cada precio', ()=>withSystem(async h=>{
  await carrito(h);
  assert.equal(h.$('#pos-fp-plan').value,'visa3');
  const box=h.$('#pos-fp-totales').textContent;
  const base=Number(box.match(/Precio sin recargo\$ ([\d.]+)/)[1].replace(/\./g,''));
  assert.match(box,/Recargo Tarjeta Visa/);assert.match(h.$('#pos-fp-cuotas').textContent,/3 cuotas de/);
  const conRecargo=base+Math.round(base*0.1);
  // 22/12/2026 · El Total grande y la barra muestran lo que paga el cliente, con el recargo.
  assert.equal(h.$('#pos-total-etq').textContent,'Total con recargo');
  assert.equal(Number(h.$('#pos-total').textContent.replace(/\D/g,'')),conRecargo);
  assert.equal(h.$('#pos-barra-total').textContent,h.$('#pos-total').textContent);
  await h.click('#pos-presupuesto');
  const doc=h.$('.print-doc').textContent;
  assert.match(doc,/Forma de pago: Tarjeta Visa crédito 3 cuotas/);
  assert.match(doc,new RegExp('Total\\$ '+conRecargo.toLocaleString('es-AR').replace(/\./g,'\\.')));
  assert.equal(h.data.tables.presupuestos[0].metadata.formaPago.recargo,Math.round(base*0.1));
},base));

test('la forma de pago elegida llega precargada a Caja', ()=>withSystem(async h=>{
  await carrito(h);
  await h.click('#pos-submit');
  assert.equal(h.data.tables.ventas[0].metadata.formaPago.medio,'Tarjeta');
  await h.nav('caja');await h.click('.caja-ver');
  assert.equal(h.$('.ep-medio').value,'Tarjeta');
},base));

test('sin forma de pago o con un medio sin recargo, el Total es el precio de lista', ()=>withSystem(async h=>{
  await carrito(h);
  const conRecargo=Number(h.$('#pos-total').textContent.replace(/\D/g,''));
  await h.change('#pos-fp-medio','Efectivo');
  assert.equal(h.$('#pos-total-etq').textContent,'Total');assert.equal(h.$('#pos-fp-totales').textContent.trim(),'');
  assert.ok(Number(h.$('#pos-total').textContent.replace(/\D/g,''))<conRecargo);
},base));
