import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// 17/12/2026 · Categorías, ofertas y combos pasan de Configuración a Artículos e inventario, solo para el Dueño y el Administrador general.
// Para que la regla no se saltee por otro lado, los demás roles tampoco crean categorías desde la ficha del artículo ni desde la importación.
function seed(rol){
  return data=>{
    const t=data.tables;data.profiles[0].rol_id=rol;
    t.sucursales=[{id:'qa',nombre:'Central',activa:true}];t.categorias=[{nombre:'Materiales'}];
    t.productos=[{codigo:'A',nombre:'Cemento',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:false}];
    t.stock_sucursal=[{id:JSON.stringify(['A','qa']),producto_codigo:'A',sucursal:'qa',cantidad:10}];
  };
}
const pick=async(selector,csv,name='datos.csv')=>{const input=document.querySelector(selector);Object.defineProperty(input,'files',{value:[{name,text:async()=>csv}],configurable:true});await input.onchange.call(input,{target:input});};
const CSV='codigo;nombre;categoria;unidad;costo\nNUE;Arena;Áridos;Unidad;300\nNU2;Cal;Materiales;Unidad;200\n';

test('Configuración ya no muestra categorías, ofertas ni combos', ()=>withSystem(async h=>{
  await h.nav('configuracion');
  const texto=document.getElementById('content').textContent;
  assert.doesNotMatch(texto,/Ofertas puntuales|Combos y kits/);
  assert.equal(document.getElementById('cfg-cat-nueva'),null);
  assert.equal(document.querySelector('.combos-tabla'),null);
},seed('dueno')));

test('Administrador general: ve las tres pestañas y crea una categoría', ()=>withSystem(async h=>{
  await h.invTab('categorias');
  assert.match(document.querySelector('.inv-tabs').textContent,/Categorías.*Ofertas.*Combos y kits/);
  await h.click('#inv-cat-nueva');h.enter('#cat-nombre','QA testing Pinturas');await h.click('#cat-ok');
  assert.equal(h.commits.length,1);assert.ok(JSON.stringify(h.commits[0].changes).includes('QA testing Pinturas'));
  assert.ok(document.querySelector('[data-ivista="categorias"].active'),'vuelve a la misma pestaña');
},seed('admin_general')));

test('Administración: en la ficha del artículo elige categoría pero no crea una nueva', ()=>withSystem(async h=>{
  await h.nav('inventario');await h.click('#inv-nuevo');
  const opciones=[...document.querySelectorAll('#ar-cat-sel option')].map(o=>o.value);
  assert.ok(opciones.includes('Materiales'));
  assert.ok(!opciones.includes('__nueva__'),'sin «Crear categoría nueva»');
  assert.match(document.getElementById('ar-cat-sel').closest('.field').textContent,/las crea el Dueño o el Administrador general/);
},seed('administrativo')));

test('Dueño: la ficha del artículo sigue ofreciendo crear una categoría nueva', ()=>withSystem(async h=>{
  await h.nav('inventario');await h.click('#inv-nuevo');
  assert.ok([...document.querySelectorAll('#ar-cat-sel option')].some(o=>o.value==='__nueva__'));
},seed('dueno')));

test('Administración: la importación no crea categorías nuevas (esa fila queda con error)', ()=>withSystem(async h=>{
  await h.nav('inventario');await h.click('#inv-importar');
  await pick('#imp-archivo',CSV);
  const vista=document.getElementById('imp-preview').textContent;
  assert.match(vista,/1 nuevos.*1 con errores/);
  assert.match(vista,/«Áridos» no existe/);
  await h.click('#imp-ok');
  const c=h.commits.at(-1).changes;
  assert.ok(c.productos.upsert.some(p=>p.codigo==='NU2'));
  assert.ok(!c.productos.upsert.some(p=>p.codigo==='NUE'));
  assert.ok(!c.categorias,'no se crea ninguna categoría');
},seed('administrativo')));

test('Dueño: la importación sí crea la categoría nueva', ()=>withSystem(async h=>{
  await h.nav('inventario');await h.click('#inv-importar');
  await pick('#imp-archivo',CSV);
  assert.match(document.getElementById('imp-preview').textContent,/2 nuevos/);
  await h.click('#imp-ok');
  assert.ok(h.commits.at(-1).changes.categorias.upsert.some(c=>c.nombre==='Áridos'));
},seed('dueno')));
