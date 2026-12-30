import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';
import {createTsLoader,root} from './helpers/load-ts.mjs';

// 21/12/2026 · Todas las tablas se ordenan tocando el encabezado de la columna.
const {sortValue}=createTsLoader()(root+'/packages/shared/src/table-sort.ts');
test('entiende fechas, montos y números; lo vacío va al final',()=>{
  assert.ok(sortValue('23/11/2026 08:51').n<sortValue('16/12/2026 10:42').n);
  assert.equal(sortValue('$ 22.460').n,22460);assert.equal(sortValue('+$ 405').n,405);assert.equal(sortValue('-$ 1.200,50').n,-1200.5);
  assert.equal(sortValue('17').n,17);assert.ok(sortValue('—').empty);assert.ok(sortValue('Sin DNI').empty);
  assert.equal(sortValue('Acuña Carlos').s,'acuña carlos');
});
function seed(d){
  const t=d.tables;d.profiles[0].rol_id='dueno';
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  t.clientes=[{id:'c1',nombre:'Bravo',limite_credito:0},{id:'c2',nombre:'alfa',limite_credito:0},{id:'c3',nombre:'Charlie',limite_credito:0}];
}
const nombres=()=>[...document.querySelectorAll('#content table tbody tr')].map(r=>r.cells[1]?.textContent.trim().split(/\s/)[0]).filter(Boolean);
test('clientes: tocar «Nombre» ordena A→Z, otra vez Z→A, y una tercera vuelve al orden original',()=>withSystem(async h=>{
  await h.nav('clientes');
  const original=nombres();
  const th=[...document.querySelectorAll('#content table thead th')].find(x=>/Nombre/.test(x.textContent));
  assert.ok(th.classList.contains('th-sort'));
  th.click();assert.deepEqual(nombres(),['alfa','Bravo','Charlie']);assert.equal(th.getAttribute('aria-sort'),'ascending');
  th.click();assert.deepEqual(nombres(),['Charlie','Bravo','alfa']);assert.equal(th.getAttribute('aria-sort'),'descending');
  th.click();assert.deepEqual(nombres(),original);assert.equal(th.getAttribute('aria-sort'),'none');
},seed));
test('el orden elegido se mantiene al volver a dibujar la pantalla',()=>withSystem(async h=>{
  await h.nav('clientes');
  [...document.querySelectorAll('#content table thead th')].find(x=>/Nombre/.test(x.textContent)).click();
  [...document.querySelectorAll('#content table thead th')].find(x=>/Nombre/.test(x.textContent)).click();
  await h.nav('inicio');await h.nav('clientes');
  assert.deepEqual(nombres(),['Charlie','Bravo','alfa']);
},seed));
