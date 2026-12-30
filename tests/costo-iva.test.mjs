import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// 17/12/2026 · «IVA de compra» en la ficha del artículo: 0% por defecto, también 10,5% y 21%. Solo informativo (se guarda en el artículo).
function seed(data){
  const t=data.tables;data.profiles[0].rol_id='dueno';
  t.sucursales=[{id:'qa',nombre:'Central',activa:true}];t.categorias=[{nombre:'Materiales'}];
  t.productos=[{codigo:'A',nombre:'Cemento',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:false,metadata:{ivaPct:21}}];
  t.stock_sucursal=[{id:JSON.stringify(['A','qa']),producto_codigo:'A',sucursal:'qa',cantidad:10}];
}
test('artículo nuevo: IVA de compra 0% por defecto y se guarda lo elegido', ()=>withSystem(async h=>{
  await h.nav('inventario');await h.click('#inv-nuevo');
  assert.deepEqual([...document.querySelectorAll('#ar-costo-iva option')].map(o=>o.textContent),['0%','10,5%','21%']);
  assert.equal(h.$('#ar-costo-iva').value,'0');
  h.enter('#ar-nom','QA testing Arena');await h.change('#ar-cat-sel','Materiales');h.enter('#ar-costo','500');
  h.$('#ar-costo-iva').value='10.5';
  await h.click('#ar-ok');
  const fila=h.commits.at(-1).changes.productos.upsert.find(p=>p.nombre==='QA testing Arena');
  assert.ok(fila,'se creó');assert.equal(fila.metadata.costoIvaPct,10.5);assert.equal(fila.metadata.ivaPct,0,'el IVA de venta es independiente: por defecto 0% (21/12)');
},seed));
test('artículo existente sin dato: muestra 0% y al guardar conserva el IVA de venta', ()=>withSystem(async h=>{
  await h.nav('inventario');await h.click('.inv-ver[data-codigo="A"]');
  await h.click([...document.querySelectorAll('.modal button')].find(e=>e.textContent.includes('Editar artículo')));
  assert.equal(h.$('#ar-costo-iva').value,'0');
  h.$('#ar-costo-iva').value='21';await h.click('#ar-ok');
  const fila=h.commits.at(-1).changes.productos.upsert.find(p=>p.codigo==='A');
  assert.equal(fila.metadata.costoIvaPct,21);assert.equal(fila.metadata.ivaPct,21);
},seed));
