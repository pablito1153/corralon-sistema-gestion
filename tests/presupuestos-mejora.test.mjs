import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// 18/12/2026 · Presupuestos a mejorar: el Punto de venta lo pide con una observación, el Dueño ve costo y ganancia,
// baja precios y/o pone un descuento, y el presupuesto vuelve con 24 horas nuevas para pasarlo a caja.
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const tick=()=>new Promise(r=>setTimeout(r,20));
const boton=(texto,dentro=document)=>[...dentro.querySelectorAll('button')].find(b=>b.textContent.trim().startsWith(texto));
function base(data){
  const t=data.tables;
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  t.clientes=[{id:'cliente',nombre:'Cliente QA',numero:1,limite_credito:0}];
  t.productos=[{codigo:'P',nombre:'Cemento QA',categoria:'Materiales',unidad:'Bolsa',costo:1000,estado:'activo',por_encargo:false,margen_pct:50,metadata:{ivaPct:21}}];
  t.stock_sucursal=[{id:'["P","qa"]',producto_codigo:'P',sucursal:'qa',cantidad:20}];
  t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,usuario:'Cajera QA',turno:'mañana',fecha_apertura:iso(new Date()),hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
}
const presupuestar=async h=>{
  await h.nav('pos');await h.change('#pos-cliente','cliente');
  await h.click('.product-pick[data-codigo="P"]');await h.click('.product-pick[data-codigo="P"]');
  await h.click('#pos-presupuesto');await tick();await h.close();
  return h.data.tables.presupuestos[0];
};
const abrirLista=async h=>{await h.nav('pos');boton('Presupuestos vigentes').click();await tick();};

test('se pide la mejora, el Dueño baja un precio y pone descuento, y vuelve con 24 horas nuevas', ()=>withSystem(async h=>{
  const pr=await presupuestar(h);
  const precio=h.data.tables.presupuesto_items[0].precio;
  assert.ok(precio>1000);
  await abrirLista(h);
  await h.click('[data-pedir-mejora="'+pr.numero+'"]');
  await h.click('#mj-pedir');
  assert.match(h.$('#form-error').textContent,/por qué/);
  h.$('#mj-obs').value='En otro corralón la bolsa sale $1.100';
  await h.click('#mj-pedir');await tick();
  assert.equal(h.data.tables.presupuestos[0].metadata.mejora.estado,'pedida');
  assert.equal(h.commits.at(-1).operation,'sale.quote');
  await h.close();
  assert.ok(!document.getElementById('pos-mejorar'),'la bandeja ya no está en Punto de venta');
  assert.equal(h.$('[data-nav-n="presupuestos"]').textContent,'1');
  await h.nav('presupuestos');
  assert.match(h.$('#pres-tabs .active').textContent,/A mejorar \(1\)/);
  await h.click('[data-mejorar="'+pr.numero+'"]');
  assert.match(h.$('#mj-form').textContent,/En otro corralón/);
  // Debajo del costo no se guarda.
  h.enter('#mj-precio-0','900');
  assert.match(h.$('#mj-totales').textContent,/debajo del costo/);
  await h.click('#mj-guardar');
  assert.match(h.$('#mj-error').textContent,/debajo del costo/);
  h.enter('#mj-precio-0','1200');h.enter('#mj-pct','5');
  h.$('#mj-resp').value='Te lo dejo a $1.200 con 5%';
  assert.match(h.$('#mj-ganancia').textContent,/280/); // 2×1200=2400, -120 → 2280, costo 2000
  await h.click('#mj-guardar');await tick();
  const c=h.commits.at(-1);
  assert.equal(c.operation,'quote.improve');
  const guardado=h.data.tables.presupuestos[0];
  assert.equal(guardado.metadata.mejora.estado,'mejorada');
  assert.equal(guardado.metadata.descuentoPct,5);assert.equal(guardado.metadata.descuento,120);
  assert.ok(new Date(guardado.metadata.validezPrecio.venceEn)-Date.now()>23.9*3600e3);
  assert.equal(h.data.tables.presupuesto_items.length,1);assert.equal(h.data.tables.presupuesto_items[0].precio,1200);
  assert.ok(!c.changes.presupuesto_items?.delete?.length,'no se borran líneas');
  assert.equal(h.$('[data-nav-n="presupuestos"]').textContent,'');
  await h.nav('pos');
  assert.match(boton('Presupuestos vigentes').textContent,/1 mejorado/);
  await abrirLista(h);
  assert.match(h.$('#modal-body').textContent,/Mejorado/);
  assert.match(h.$('#modal-body').textContent,/Te lo dejo/);
},base));

test('el Dueño responde que no se puede mejorar, con comentario, sin cambiar precios', ()=>withSystem(async h=>{
  const pr=await presupuestar(h);
  const precio=h.data.tables.presupuesto_items[0].precio;
  await abrirLista(h);
  await h.click('[data-pedir-mejora="'+pr.numero+'"]');
  h.$('#mj-obs').value='El cliente pide mejor precio';await h.click('#mj-pedir');await tick();await h.close();
  await h.nav('presupuestos');await h.click('[data-mejorar="'+pr.numero+'"]');
  h.enter('#mj-precio-0','1');
  await h.click('#mj-rechazar');
  assert.match(h.$('#mj-error').textContent,/por qué no/);
  h.$('#mj-resp').value='Ya está al costo';
  await h.click('#mj-rechazar');await tick();
  assert.equal(h.commits.at(-1).operation,'quote.improve');
  assert.equal(h.data.tables.presupuestos[0].metadata.mejora.estado,'rechazada');
  assert.equal(h.data.tables.presupuesto_items[0].precio,precio);
  assert.ok(!h.commits.at(-1).changes.presupuesto_items,'no manda líneas');
},base));

// 23/12/2026 · Módulo Presupuestos del Dueño.
const pedirMejora=async(h,pr,obs='El cliente pide mejor precio')=>{
  await abrirLista(h);await h.click('[data-pedir-mejora="'+pr.numero+'"]');
  h.$('#mj-obs').value=obs;await h.click('#mj-pedir');await tick();await h.close();
};
test('el módulo lista todos los presupuestos con total, ganancia, estado y filtros', ()=>withSystem(async h=>{
  await h.nav('presupuestos');
  const filas=()=>[...document.querySelectorAll('#parcial-pres-lista tbody tr')].map(r=>r.textContent);
  assert.match(h.$('#pres-tabs .active').textContent,/Todos/);
  assert.equal(filas().length,3);
  assert.match(filas()[0],/PRES-10/);assert.match(filas()[0],/Sin responder/);assert.match(filas()[0],/Vencido/);
  assert.match(filas()[1],/Convertido en pedido/);assert.match(filas()[1],/pedido #7/);
  assert.match(filas()[2],/1\.000/); // 2×1500 − costo 2×1000
  await h.change('#pres-estado','rechazado');assert.equal(filas().length,1);assert.match(filas()[0],/PRES-8/);
  await h.change('#pres-estado','todos');await h.change('#pres-vendedor','Vera');assert.equal(filas().length,1);assert.match(filas()[0],/PRES-9/);
  await h.change('#pres-vendedor','');
  h.$('#pres-buscar').value='pres-8';await h.$('#pres-buscar').oninput({target:h.$('#pres-buscar')});
  assert.equal(filas().length,1);assert.match(filas()[0],/PRES-8/);
  await h.click('[data-pres-ver="PRES-8"]');assert.match(h.$('.print-doc').textContent,/PRES-8/);
},d=>{
  base(d);
  const fila=(numero,estado,vendedor,metadata={},extra={})=>({numero,cliente_id:'cliente',sucursal:'qa',fecha:'2026-01-05',fecha_vencimiento:'2026-01-06',estado,metadata:{hora:'10:00',vendedor,...metadata},...extra});
  d.tables.presupuestos=[fila('PRES-8','rechazado','Beto'),fila('PRES-9','convertido','Vera',{},{pedido_numero:7}),fila('PRES-10','vigente','Beto',{mejora:{estado:'pedida',observacion:'Precio de la competencia'}})];
  d.tables.presupuesto_items=d.tables.presupuestos.map(p=>({id:JSON.stringify([p.numero,0]),presupuesto_id:p.numero,orden:0,codigo:'P',nombre:'Cemento QA',cantidad:2,precio:1500,metadata:{costo:1000}}));
}));

test('lo que escribe el Dueño sobrevive a un redibujado, y si el vendedor cambió el presupuesto no se guarda a ciegas', ()=>withSystem(async h=>{
  const pr=await presupuestar(h);await pedirMejora(h,pr);
  await h.nav('presupuestos');await h.click('[data-mejorar="'+pr.numero+'"]');
  h.enter('#mj-precio-0','1200');h.$('#mj-resp').value='Va a $1.200';h.enter('#mj-pct','2');
  await h.change('#sel-sucursal','qa');
  assert.equal(Number(h.$('#mj-precio-0').value),1200);assert.equal(h.$('#mj-resp').value,'Va a $1.200');
  // Volver a la lista tampoco lo pierde.
  await h.click('#mj-volver');await h.click('[data-mejorar="'+pr.numero+'"]');
  assert.equal(Number(h.$('#mj-precio-0').value),1200);
  // El vendedor cambia la cantidad desde otra computadora.
  h.remote({presupuesto_items:{upsert:[{...h.data.tables.presupuesto_items[0],cantidad:5}]}});
  const antes=h.commits.length;
  await h.click('#btn-bell');await tick();await h.close();
  await h.click('#mj-guardar');await tick();
  if(document.getElementById('mj-form'))assert.match(h.$('#mj-form').textContent,/El vendedor modificó este presupuesto/);
  assert.ok(!h.commits.slice(antes).some(c=>c.operation==='quote.improve'));
  assert.equal(h.data.tables.presupuestos[0].metadata.mejora.estado,'pedida');
  // Ya revisado, se guarda sobre los datos nuevos.
  h.enter('#mj-precio-0','1200');await h.click('#mj-guardar');await tick();
  assert.equal(h.commits.at(-1).operation,'quote.improve');
  assert.equal(h.data.tables.presupuesto_items[0].precio,1200);assert.equal(h.data.tables.presupuesto_items[0].cantidad,5);
},base));

test('el vendedor conserva Presupuestos vigentes en Punto de venta y no tiene el módulo', ()=>withSystem(async h=>{
  assert.ok(h.$('[data-nav="presupuestos"]').classList.contains('hidden-role'));
  await h.nav('presupuestos');
  assert.ok(!document.getElementById('pres-tabs'));
  await h.nav('pos');
  assert.ok(boton('Presupuestos vigentes'));
  boton('Presupuestos vigentes').click();await tick();
  assert.match(h.$('#modal-title').textContent,/Presupuestos vigentes/);
},d=>{base(d);d.profiles[0].rol_id='vendedor_pos';}));
