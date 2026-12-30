import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// Correcciones pedidas por el dueño el 26/10: consumidor final, venta sin stock en reparto,
// Despacho en mostrador con retiros parciales, programados/archivo, motivo de cancelación,
// recibo e interés por demora en pagos pendientes, y cierre de caja con cheques verificado.
const hoy=new Date().toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'});
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const wait=()=>new Promise(r=>setTimeout(r,0));

function base(data,{stock=20}={}){
 const t=data.tables;
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 t.zonas_entrega=[{id:'z1',nombre:'Centro',rural:false,flete_fijo:0,km_default:0}];
 t.clientes=[{id:'cliente',nombre:'Cliente QA',direccion:'Calle QA 100',localidad:'Villa QA',telefono:'3850000000',zona_id:'z1',limite_credito:0},
  {id:'consumidor-final',nombre:'Consumidor final',limite_credito:0,metadata:{sistema:true}}];
 t.productos=[{codigo:'P',nombre:'Cemento QA',categoria:'Materiales',unidad:'Bolsa',costo:100,estado:'activo',por_encargo:false,metadata:{ivaPct:21}}];
 t.stock_sucursal=[{id:'["P","qa"]',producto_codigo:'P',sucursal:'qa',cantidad:stock}];
 t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,usuario:'Cajera QA',turno:'mañana',fecha_apertura:iso(new Date()),hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
}
function venta(data,{numero=1,modalidad='retiro',cantidad=1,estado='esperando_cobro',cliente='cliente',fecha=iso(new Date()),entrega={}}={}){
 const t=data.tables;
 t.ventas.push({numero,cliente_id:cliente,vendedor:'Propietario QA',sucursal:'qa',subtotal:100*cantidad,descuento:0,total:100*cantidad,descuento_pct:0,estado,condicion:'contado',modalidad,fecha,hora:'10:00',
  entrega:modalidad==='reparto'?{tipo:'envio',direccion:'Calle QA 100',zonaId:'z1',costoEnvio:0,...entrega}:{tipo:'retiro',...entrega},metadata:{}});
 t.venta_items.push({id:JSON.stringify([numero,0]),venta_numero:numero,codigo:'P',nombre:'Cemento QA',cantidad,precio:100,costo:100,orden:0,metadata:{ventaStock:true}});
}
const stock=(h,codigo='P')=>h.data.tables.stock_sucursal.find(r=>r.producto_codigo===codigo).cantidad;
const lastOperation=h=>h.commits.at(-1).operation;

test('consumidor final: sin acopio ni pago pendiente; el reparto pide quién recibe y el teléfono',()=>withSystem(async h=>{
 await h.nav('pos');
 assert.ok(document.querySelector('#pos-cliente option[value="consumidor-final"]'));
 await h.change('#pos-cliente','consumidor-final');h.enter('#pos-cf-nombre','QA testing Comprador');
 assert.equal(h.$('input[name="pos-modalidad"][value="acopio"]').disabled,true);
 await h.click('.product-pick[data-codigo="P"]');
 const reparto=h.$('input[name="pos-modalidad"][value="reparto"]');reparto.checked=true;await reparto.onchange.call(reparto,{target:reparto});
 h.enter('#pos-env-dir','Calle Única 1');await h.change('#pos-env-zona','z1');
 await h.click('#pos-submit');assert.match(document.body.textContent,/quién recibe/);assert.equal(h.data.tables.ventas.length,0);
 h.enter('#pos-env-recibe','Juan QA');await h.click('#pos-submit');assert.match(document.body.textContent,/teléfono/);
 h.enter('#pos-env-tel','3851111111');await h.click('#pos-submit');
 const v=h.data.tables.ventas[0];assert.equal(v.cliente_id,'consumidor-final');assert.equal(v.entrega.recibe,'Juan QA');
 await h.nav('caja');await h.click('.caja-ver');
 assert.equal(h.$('#cobro-parcial-box').style.display,'none');assert.equal(document.getElementById('cobro-contra'),null);
 await h.click('#cobro-confirmar');
 const e=h.data.tables.entregas.find(x=>x.metadata.tipo==='reparto');assert.match(e.observaciones,/Recibe: Juan QA/);
},data=>base(data)));

test('retiro inmediato sin stock no se emite; reparto sin stock se vende y espera la mercadería',()=>withSystem(async h=>{
 await h.nav('pos');await h.change('#pos-cliente','cliente');await h.click('.product-pick[data-codigo="P"]');await h.change('.pos-qty','5');
 await h.click('#pos-submit');assert.match(document.body.textContent,/retiro inmediato/);assert.equal(h.data.tables.ventas.length,0);
 const reparto=h.$('input[name="pos-modalidad"][value="reparto"]');reparto.checked=true;await reparto.onchange.call(reparto,{target:reparto});
 assert.equal(h.raw('#pos-env-dir'),'Calle QA 100');
 await h.click('#pos-submit');assert.equal(h.data.tables.ventas.length,1);
 await h.nav('caja');await h.click('.caja-ver');assert.match(h.$('#modal-body').textContent,/Se puede cobrar/);await h.click('#cobro-confirmar');
 assert.equal(stock(h),0);
 const e=h.data.tables.entregas[0];assert.deepEqual(e.metadata.faltantes,{P:3});
 await h.nav('entregas');await h.change('.entrega-estado-sel[data-id="'+e.id+'"]','listo_despacho');
 assert.equal(h.data.tables.entregas[0].estado,'pendiente');assert.match(document.body.textContent,/Falta mercadería/);
 // Llega la mercadería y Despacho la toma del stock.
 await h.nav('inventario');await h.click('.inv-ver[data-codigo="P"]');await h.click('#inv-mov-ingreso');h.$('#mov-cant').value='10';h.$('#mov-obs').value='Ingreso de mercadería QA';await h.click('#mov-confirmar');
 await h.nav('entregas');await h.click('.entrega-tomar-stock');
 assert.equal(lastOperation(h),'delivery.stock');assert.equal(stock(h),7);assert.deepEqual(h.data.tables.entregas[0].metadata.faltantes,{P:0});
 await h.change('.entrega-estado-sel[data-id="'+e.id+'"]','listo_despacho');assert.equal(h.data.tables.entregas[0].estado,'listo_despacho');
},data=>base(data,{stock:2})));

test('cada artículo sale por su despacho: el martillo por mostrador y el cemento en el camión',()=>withSystem(async h=>{
 await h.nav('pos');await h.change('#pos-cliente','cliente');
 await h.click('.product-pick[data-codigo="P"]');await h.click('.product-pick[data-codigo="M"]');
 const reparto=h.$('input[name="pos-modalidad"][value="reparto"]');reparto.checked=true;await reparto.onchange.call(reparto,{target:reparto});
 assert.match(h.$('#pos-cart-list').textContent,/Cemento QA Galpón/);assert.match(h.$('#pos-cart-list').textContent,/Martillo QA Mostrador/);
 assert.match(h.$('#content').textContent,/Van a domicilio: 1 · se retiran: 1/);
 await h.click('#pos-submit');assert.deepEqual(h.data.tables.venta_items.map(i=>i.metadata.despacho),['galpon','mostrador']);assert.deepEqual(h.data.tables.venta_items.map(i=>i.metadata.retira),[false,true]);
 await h.nav('caja');await h.click('.caja-ver');await h.click('#cobro-confirmar');
 const mostrador=h.data.tables.entregas.find(e=>e.metadata.despacho==='mostrador'),camion=h.data.tables.entregas.find(e=>e.metadata.tipo==='reparto');
 // Las dos cosas salen del stock al cobrar (desde el 23/12/2026); entregar solo marca la entrega.
 assert.equal(stock(h),19);assert.equal(stock(h,'M'),4);assert.equal(mostrador.metadata.reservado,undefined);assert.equal(camion.metadata.reservado,undefined);
 await h.nav('mostrador');assert.match(h.$('#content').textContent,/Martillo QA × 1/);assert.equal(document.querySelector('.entrega-parcial'),null);
 await h.click('.entrega-ya');assert.equal(lastOperation(h),'delivery.edit');assert.equal(stock(h,'M'),4);
 await h.nav('entregas');await h.click('[data-rtab="tablero"]');assert.match(h.$('#content').textContent,/Cemento QA × 1/);assert.doesNotMatch(h.$('#content .kanban').textContent,/Martillo/);
},data=>{base(data);data.tables.productos.push({codigo:'M',nombre:'Martillo QA',categoria:'Herramientas',unidad:'Unidad',costo:50,estado:'activo',por_encargo:false,metadata:{ivaPct:21}});
 data.tables.stock_sucursal.push({id:'["M","qa"]',producto_codigo:'M',sucursal:'qa',cantidad:5});}));

test('envío con una parte que se retira: cemento por galpón, malla en el camión y martillo por mostrador',()=>withSystem(async h=>{
 await h.nav('pos');await h.change('#pos-cliente','cliente');
 for(const c of ['P','S','M'])await h.click('.product-pick[data-codigo="'+c+'"]');
 const reparto=h.$('input[name="pos-modalidad"][value="reparto"]');reparto.checked=true;await reparto.onchange.call(reparto,{target:reparto});
 // Por defecto lo de galpón va a domicilio y lo de mostrador se retira; el cemento se cambia a "Se retira".
 assert.deepEqual([...document.querySelectorAll('.pos-modo')].map(x=>x.value),['envio','envio','retira']);
 await h.change('.pos-modo[data-idx="0"]','retira');
 await h.click('#pos-submit');assert.deepEqual(h.data.tables.venta_items.map(i=>i.metadata.retira),[true,false,true]);
 await h.nav('caja');await h.click('.caja-ver');await h.click('#cobro-confirmar');
 const por=k=>h.data.tables.entregas.find(e=>k==='camion'?e.metadata.tipo==='reparto':e.metadata.despacho===k&&e.metadata.tipo==='inmediata');
 assert.equal(h.data.tables.entregas.length,3);
 for(const k of ['galpon','mostrador','camion'])assert.equal(por(k).metadata.reservado,undefined);
 assert.match(por('camion').observaciones,/otra parte se retira en mostrador, otra parte se retira en galpón/);
 // Todo baja al cobrar, lo que va en el camión y lo que se retira.
 assert.equal(stock(h,'S'),4);assert.equal(stock(h),19);assert.equal(stock(h,'M'),4);
 await h.nav('entregas');assert.match(h.$('#content').textContent,/Cemento QA × 1/);await h.click('.entrega-ya');assert.equal(stock(h),19);
 await h.click('[data-rtab="tablero"]');assert.match(h.$('#content .kanban').textContent,/Malla QA/);assert.doesNotMatch(h.$('#content .kanban').textContent,/Cemento|Martillo/);
},data=>{base(data);data.tables.productos.push({codigo:'S',nombre:'Malla QA',categoria:'Hierros',unidad:'Unidad',costo:80,estado:'activo',por_encargo:false,metadata:{ivaPct:21}},
  {codigo:'M',nombre:'Martillo QA',categoria:'Herramientas',unidad:'Unidad',costo:50,estado:'activo',por_encargo:false,metadata:{ivaPct:21}});
 data.tables.stock_sucursal.push({id:'["S","qa"]',producto_codigo:'S',sucursal:'qa',cantidad:5},{id:'["M","qa"]',producto_codigo:'M',sucursal:'qa',cantidad:5});}));

test('retira en galpón: el stock baja al cobrar y cada retiro parcial lleva su remito',()=>withSystem(async h=>{
 await h.nav('caja');await h.click('.caja-ver');await h.click('#cobro-confirmar');
 assert.equal(stock(h),10);assert.equal(h.data.tables.entregas[0].metadata.reservado,undefined);assert.equal(h.data.tables.movimientos_stock.length,1);
 assert.equal(h.data.tables.entregas[0].metadata.despacho,'galpon');
 await h.nav('pos');assert.match(h.$('.product-pick[data-codigo="P"]').textContent,/Stock 10/);
 await h.nav('entregas');assert.match(h.$('#content').textContent,/Cemento QA × 10/);
 await h.click('.entrega-parcial');h.$('.parcial-cant[data-idx="0"]').value='4';await h.click('#parcial-ok');
 let e=h.data.tables.entregas[0];assert.deepEqual(e.metadata.retirado,[4]);assert.notEqual(e.estado,'entregado');
 assert.equal(lastOperation(h),'delivery.edit');assert.equal(stock(h),10);
 assert.match(h.$('.print-doc').textContent,/REMITO DE RETIRO PARCIAL/);assert.match(h.$('.print-doc').textContent,/Queda pendiente de retiro: Cemento QA × 6/);
 await h.nav('entregas');assert.match(h.$('#content').textContent,/ya retiró 4 de 10/);
 await h.click('.entrega-ya');e=h.data.tables.entregas[0];assert.equal(e.estado,'entregado');assert.deepEqual(e.metadata.retirado,[10]);
 assert.equal(stock(h),10);assert.equal(h.data.tables.movimientos_stock.length,1);
},data=>{base(data);venta(data,{cantidad:10});}));

test('galpón: lo más viejo primero, lo de otro día en Programados y lo entregado antes en el archivo',()=>withSystem(async h=>{
 await h.nav('entregas');
 const cards=[...document.querySelectorAll('#content .kanban-card')].map(c=>c.dataset.id);
 assert.deepEqual(cards,['vieja','nueva']);assert.match(h.$('#content').textContent,/Atrasada 3 días/);
 await h.click('[data-rtab="programados"]');assert.match(h.$('#content').textContent,/futura/);
 await h.click('[data-rtab="archivo"]');assert.match(h.$('#content').textContent,/20\/10\/2026/);assert.equal(document.querySelector('#content option[value="en_reparto"]'),null);
 h.enter('#arch-buscar','nada que coincida');await wait();assert.match(h.$('#content').textContent,/No hay entregas archivadas/);
},data=>{base(data);const d=n=>{const x=new Date();x.setDate(x.getDate()+n);return iso(x);};
 const e=(id,fecha,estado='listo_despacho',hist=hoy)=>({id,cliente_id:'cliente',sucursal:'qa',direccion:'Retira en galpón',fecha_prevista:fecha,estado,observaciones:id,historial:[{estado,fecha:hist,usuario:'QA'}],metadata:{tipo:'inmediata',despacho:'galpon'}});
 data.tables.entregas=[e('nueva',d(0)),e('vieja',d(-3)),e('futura',d(2)),e('archivada',d(-5),'entregado','20/10/2026')];
 data.tables.entrega_items=data.tables.entregas.map((x,i)=>({id:JSON.stringify([x.id,0]),entrega_id:x.id,codigo:'P',nombre:'Cemento QA',cantidad:1,orden:0}));
}));

test('cancelar un pedido en Caja exige el motivo y queda a la vista',()=>withSystem(async h=>{
 await h.nav('caja');await h.click('.caja-ver');await h.click('#cobro-cancelar');
 await h.click('#cancel-confirmar');assert.match(h.$('#cancel-error').textContent,/por qué/);assert.equal(h.data.tables.ventas[0].estado,'esperando_cobro');
 h.$('#cancel-motivo').value='El cliente no vino a pagar';await h.click('#cancel-confirmar');
 const v=h.data.tables.ventas[0];assert.equal(v.estado,'cancelado');assert.equal(v.metadata.motivoCancelacion,'El cliente no vino a pagar');
 await h.change('#caja-filtro','cancelado');assert.match(h.$('#content').textContent,/El cliente no vino a pagar/);
},data=>{base(data);venta(data);}));

test('pago pendiente: fecha del pedido, interés por demora en caja y recibo de pago',()=>withSystem(async h=>{
 await h.nav('caja');await h.change('#caja-filtro','pendiente_pago');
 assert.match(h.$('#content').textContent,/hace 4 días/);
 await h.click('.caja-ver');
 await h.change('#cobro-interes-tipo','pct');const valor=h.$('#cobro-interes-valor');valor.value='10';await valor.oninput.call(valor,{target:valor});
 assert.match(h.$('#cobro-interes-monto').textContent,/20/);
 await h.click('#cobro-confirmar');
 const pago=h.data.tables.venta_pagos.at(-1);assert.equal(pago.monto,200);assert.equal(pago.recargo,20);assert.equal(pago.metadata.recargoTipo,'demora');
 const mov=h.data.tables.movimientos_caja.at(-1);assert.equal(mov.recargo,20);assert.equal(h.data.tables.ventas[0].estado,'pagado');
 await h.click(document.querySelector('#modal-foot .btn-primary')||[...document.querySelectorAll('button')].find(b=>/recibo de pago/i.test(b.textContent)));
 const doc=h.$('.print-doc').textContent;assert.match(doc,/RECIBO DE PAGO/);assert.match(doc,/Interés por demora/);assert.match(doc,/Venta cancelada por completo/);
},data=>{base(data);const d=new Date();d.setDate(d.getDate()-4);venta(data,{cantidad:2,estado:'pendiente_pago',fecha:iso(d)});}));

test('cierre: la cajera carga los cheques y el dueño verifica medios y transferencias',()=>withSystem(async h=>{
 await h.nav('cajadiaria');await h.click('[data-ctab="pos"]');
 await h.click([...document.querySelectorAll('#content button')].find(b=>b.textContent.trim()==='Cerrar turno'));
 h.$('#cd-contado').value='0';h.$('#cd-cheques-monto').value='100000';h.$('#cd-cheques-cant').value='';await h.click('#cd-confirmar-cierre');
 assert.match(document.body.textContent,/Contá los cheques físicos/);
 h.$('#cd-cheques-cant').value='2';h.$('#cd-obs').value='Diferencia explicada';await h.click('#cd-confirmar-cierre');
 const cierre=h.data.tables.cierres_caja[0];assert.deepEqual(cierre.metadata.chequesContado,{monto:100000,cantidad:2});
 await h.nav('cajadiaria');await h.click('[data-ctab="control"]');await h.click('.cc-controlar');
 assert.match(h.$('#modal-body').textContent,/Cheques físicos/);assert.doesNotMatch(h.$('#modal-body').textContent,/no dinerari/i);
 const sel=h.$('.ctl-verif[data-kind="mov"]');sel.value='mal';await h.click('#ctl-ok');assert.match(document.body.textContent,/observación de lo que no coincide/);
 h.$('.ctl-verif-obs[data-kind="mov"]').value='No figura en el banco';await h.click('#ctl-ok');
 const v=h.data.tables.cierres_caja[0].metadata.verificacion;assert.equal(Object.values(v.movimientos)[0].ok,'mal');assert.equal(Object.values(v.movimientos)[0].obs,'No figura en el banco');
 assert.equal(v.medios['E-cheq'].ok,'ok');
},data=>{base(data);const t=data.tables;
 t.movimientos_caja=[{id:'m1',pedido_numero:null,tipo:'cobro_cc',canal:'pos',sucursal:'qa',medio_pago:'E-cheq',monto:5000,fecha:iso(new Date()),hora:'09:00',usuario:'Cajera QA',acreditacion:'pendiente',referencia:'EQ-1',metadata:{clienteId:'cliente'}}];
 t.caja_movimientos=[{id:'["[\\"pos\\",\\"qa\\"]",0]',caja_id:'["pos","qa"]',tipo:'apertura',descripcion:'Apertura de turno',monto:0,hora:'08:00',medio_pago:'Efectivo',orden:0,metadata:{fecha:hoy}},
  {id:'["[\\"pos\\",\\"qa\\"]",1]',caja_id:'["pos","qa"]',tipo:'ingreso',descripcion:'Cobro cuenta corriente (E-cheq)',monto:5000,hora:'09:00',medio_pago:'E-cheq',orden:1,metadata:{fecha:hoy,movimientoId:'m1',acreditacion:'pendiente'}}];
}));
