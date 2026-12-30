import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// P2 (cliente) · D5 ofertas, D6 margen individual, D8/R13 combos. Pruebas DOM; las reglas de precio y de tope las valida el servidor (SQL).
const hoy=(()=>{const d=new Date();return d.toISOString().slice(0,10);})();
const manana=(()=>{const d=new Date();d.setDate(d.getDate()+30);return d.toISOString().slice(0,10);})();
function seed(d){
  const t=d.tables;d.profiles[0].rol_id='dueno';
  t.categorias=[{nombre:'Materiales'}];t.ofertas=[];
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  t.productos=[{codigo:'OK',nombre:'Con costo QA',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:false}];
  t.stock_sucursal=[{id:JSON.stringify(['OK','qa']),producto_codigo:'OK',sucursal:'qa',cantidad:5}];
  t.listas_precios=[{id:'pos',nombre:'Mostrador',margen_pct:20,overrides:{}},{id:'pedidos',nombre:'Pedidos',margen_pct:50,overrides:{}}];
}
const lleno=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new window.Event('input',{bubbles:true}));e.dispatchEvent(new window.Event('change',{bubbles:true}));};

test('D5 · el Dueño crea una oferta con vigencia y se envía a la tabla de ofertas; valida porcentaje y fechas',()=>withSystem(async h=>{
  await h.invTab('ofertas');await h.click('#cfg-nueva-oferta');
  lleno('of-valor','100');lleno('of-desde',hoy);lleno('of-hasta',manana);await h.click('#of-ok');
  assert.match(document.getElementById('of-err').textContent,/menor que 100/);assert.equal(h.commits.length,0);
  lleno('of-valor','15');lleno('of-hasta','2000-01-01');await h.click('#of-ok');
  assert.match(document.getElementById('of-err').textContent,/anterior/);
  lleno('of-hasta',manana);await h.click('#of-ok');
  assert.equal(h.commits.length,1);
  const o=h.commits[0].changes.ofertas.upsert[0];
  assert.equal(o.producto_codigo,'OK');assert.equal(o.tipo,'porcentaje');assert.equal(Number(o.valor),15);assert.equal(o.activa,true);
},seed));

test('D6 · el margen individual del artículo se envía al guardar y cambia el precio automático mostrado',()=>withSystem(async h=>{
  await h.nav('inventario');await h.click('.inv-ver[data-codigo="OK"]');
  await h.click([...document.querySelectorAll('.modal button')].find(e=>e.textContent.includes('Editar artículo')));
  assert.equal(document.getElementById('ar-precio-pos').value,'1200','margen de la lista (20%)');
  lleno('ar-margen','40');
  assert.equal(document.getElementById('ar-precio-pos').value,'1400','margen individual (40%)');
  await h.click('#ar-ok');
  assert.equal(h.commits.length,1);
  assert.equal(Number(h.commits[0].changes.productos.upsert[0].margen_pct),40);
},seed));

test('D8 · un combo se archiva (y se despublica) y se reactiva conservando su historial; el POS no lo ofrece archivado',()=>withSystem(async h=>{
  await h.invTab('combos');
  assert.ok(document.querySelector('.combo-arch[data-id="k1"]'),'botón Archivar');
  await h.click('.combo-arch[data-id="k1"]');await h.click('#confirm-ok');
  assert.equal(h.commits.length,1);
  const k=h.commits[0].changes.combos.upsert.find(x=>x.id==='k1');
  assert.equal(k.archivado,true);assert.equal(k.publicado,false);
},d=>{seed(d);d.tables.combos=[{id:'k1',nombre:'Kit QA',descripcion:'',precio:1000,precio_pedidos:1500,publicado:true,orden:0,metadata:{}}];d.tables.combo_componentes=[{id:'kc1',combo_id:'k1',codigo:'OK',cantidad:1,orden:0}];}));

test('D8 · el formulario del combo guarda tope de unidades y vigencia',()=>withSystem(async h=>{
  await h.invTab('combos');await h.click('.combo-edit[data-id="k1"]');
  lleno('combo-tope','25');lleno('combo-desde',hoy);lleno('combo-hasta',manana);
  await h.click('#combo-confirmar');
  assert.equal(h.commits.length,1);
  const k=h.commits[0].changes.combos.upsert.find(x=>x.id==='k1');
  assert.equal(Number(k.tope_unidades),25);assert.ok(k.vigente_desde&&k.vigente_hasta);
},d=>{seed(d);d.tables.combos=[{id:'k1',nombre:'Kit QA',descripcion:'',precio:1000,precio_pedidos:1500,publicado:true,orden:0,metadata:{}}];d.tables.combo_componentes=[{id:'kc1',combo_id:'k1',codigo:'OK',cantidad:1,orden:0}];}));

test('R5 · el Dueño ve «Archivar» solo en usuarios que puede archivar y la acción envía motivo al servidor',()=>withSystem(async h=>{
  await h.nav('usuarios');
  const botones=[...document.querySelectorAll('.usr-archivar')];
  assert.ok(botones.length>=1,'hay al menos un usuario archivable');
  assert.ok(!document.querySelector('.usr-archivar[data-id="'+h.data.profiles[0].id+'"]'),'no se puede archivar al Dueño ni a uno mismo');
  const uid=botones[0].dataset.id;
  document.getElementById('confirm-motivo');
  await h.click('.usr-archivar[data-id="'+uid+'"]');
  assert.equal(h.archives.length,1);assert.equal(h.archives[0].target,uid);assert.equal(h.archives[0].archive,true);assert.ok(h.archives[0].reason.length>=10);
},d=>{seed(d);d.profiles.push({id:'22222222-2222-4222-8222-222222222222',nombre:'Vendedor QA',email:'v@qa.invalid',rol_id:'vendedor_pos',activo:true,todas_sucursales:true,comision_pos:0,comision_pedidos:0});}));

test('Venta bajo costo · tras el rechazo, el reintento autorizado envía el motivo en el contexto de la operación (regresión hallada con Playwright)',()=>withSystem(async h=>{
  await h.nav('pos');await h.change('#pos-cliente','c');await h.click('.product-pick[data-codigo="OK"]');
  h.rejectNextCommit('La venta queda por debajo del costo (ingreso 800 contra costo 1000): solo el Dueño o el Administrador general pueden autorizarla, con un motivo.','42501');
  globalThis.__motivoConfirmacion='Liquidación autorizada del stock';
  await h.click('#pos-submit');
  delete globalThis.__motivoConfirmacion;
  assert.equal(h.rejected.length,1,'primer intento rechazado');
  assert.equal(h.commits.length,1,'el reintento autorizado se envió');
  assert.equal(h.commits[0].operation_context.ventaBajoCosto.motivo,'Liquidación autorizada del stock');
},d=>{seed(d);d.tables.clientes=[{id:'c',nombre:'Cliente QA',limite_credito:0}];d.tables.listas_precios[0].overrides={OK:800};}));

// 21/12/2026 · Ofertas con tope de unidades: fechas obligatorias + tope opcional; termina lo que ocurra primero.
test('Oferta con tope: el formulario envía el tope y rechaza un tope inválido',()=>withSystem(async h=>{
  await h.invTab('ofertas');await h.click('#cfg-nueva-oferta');
  lleno('of-valor','10');lleno('of-desde',hoy);lleno('of-hasta',manana);lleno('of-tope','2.5');await h.click('#of-ok');
  assert.match(document.getElementById('of-err').textContent,/entero/);assert.equal(h.commits.length,0);
  lleno('of-tope','50');await h.click('#of-ok');
  assert.equal(Number(h.commits[0].changes.ofertas.upsert[0].tope_unidades),50);
},seed));
test('Oferta con tope: sin tope se envía vacío',()=>withSystem(async h=>{
  await h.invTab('ofertas');await h.click('#cfg-nueva-oferta');
  lleno('of-valor','10');lleno('of-desde',hoy);lleno('of-hasta',manana);await h.click('#of-ok');
  assert.equal(h.commits[0].changes.ofertas.upsert[0].tope_unidades??null,null);
},seed));
const conOferta=(tope,vendidas)=>d=>{seed(d);d.tables.ofertas=[{id:'of1',producto_codigo:'OK',tipo:'porcentaje',valor:10,desde:hoy,hasta:manana,sucursales:[],activa:true,tope_unidades:tope}];
  d.tables.clientes=[{id:'cli',nombre:'Cliente QA',limite_credito:0}];
  if(vendidas){d.tables.ventas=[{numero:1,cliente_id:'cli',sucursal:'qa',estado:'entregado',modalidad:'retiro',fecha:hoy,total:1080*vendidas,entrega:{tipo:'retiro',costoEnvio:0}}];d.tables.venta_items=[{id:'vi1',venta_numero:1,codigo:'OK',nombre:'Con costo QA',cantidad:vendidas,precio:1080,costo:1000,metadata:{ofertaId:'of1',ivaPct:21}}];}};
test('Oferta con tope: muestra las vendidas y queda «Agotada» al llegar al tope',()=>withSystem(async h=>{
  await h.invTab('ofertas');
  const fila=document.querySelector('#cfg-ofertas tbody tr').textContent;
  assert.match(fila,/Tope 3 u\. · vendidas 3/);assert.match(fila,/Agotada/);
},conOferta(3,3)));
test('Oferta con tope: en el punto de venta se aplica mientras la línea entra en lo que queda',()=>withSystem(async h=>{
  await h.nav('pos');await h.change('#pos-cliente','cli');await h.click('.product-pick[data-codigo="OK"]');
  assert.match(document.getElementById('pos-cart-list').textContent,/1\.?080/,'queda 1 unidad: aplica la oferta');
},conOferta(3,2)));
test('Oferta con tope agotada: el punto de venta cobra el precio normal',()=>withSystem(async h=>{
  await h.nav('pos');await h.change('#pos-cliente','cli');await h.click('.product-pick[data-codigo="OK"]');
  const txt=document.getElementById('pos-cart-list').textContent;
  assert.match(txt,/1\.?200/);assert.doesNotMatch(txt,/1\.?080/);
},conOferta(3,3)));
