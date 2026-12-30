import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// 21/12/2026 · Ayudas «?»: un diccionario de títulos agrega la explicación en cualquier etiqueta o encabezado.
function seed(d){
  const t=d.tables;d.profiles[0].rol_id='dueno';
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];t.categorias=[{nombre:'Materiales'}];
  t.productos=[{codigo:'OK',nombre:'Con costo QA',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:false}];
}
const tip=campo=>[...document.querySelectorAll('label,th')].find(el=>el.textContent.replace(/\s+/g,' ').trim()===campo)?.querySelector('.ayuda-tip');

test('el formulario de artículo explica la diferencia entre IVA de compra e IVA de venta',()=>withSystem(async h=>{
  await h.nav('inventario');
  await h.click([...document.querySelectorAll('#content button')].find(b=>/Nuevo artículo/.test(b.textContent)));
  const costo=tip('IVA de compra'),producto=tip('IVA de venta');
  assert.ok(costo&&producto,'los dos tienen «?»');
  assert.match(costo.dataset.ayuda,/Solo informativo/);
  assert.match(producto.dataset.ayuda,/incluido en el precio de venta/);
  assert.equal(costo.textContent,'','el «?» no agrega texto a la etiqueta');
  assert.equal(document.getElementById('ar-costo-iva').getAttribute('aria-label')??document.querySelector('label[for="ar-costo-iva"]')?.textContent,'IVA de compra');
},seed));

test('tocar el «?» muestra el globo y no activa la casilla de su etiqueta; Escape lo cierra sin cerrar la ventana',()=>withSystem(async h=>{
  await h.nav('usuarios');await h.click('#usr-nuevo');
  const activa=document.getElementById('uf-activo');const antes=activa.checked;
  const t=tip('Cuenta activa');assert.ok(t);
  t.dispatchEvent(new window.MouseEvent('click',{bubbles:true,cancelable:true}));
  assert.equal(activa.checked,antes,'la casilla no cambia');
  const pop=document.getElementById('ayuda-pop');assert.ok(pop&&!pop.hidden);assert.match(pop.textContent,/no puede ingresar/);
  document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.ok(pop.hidden);
  assert.ok(document.getElementById('modal-overlay').classList.contains('open'),'la ventana sigue abierta');
},seed));

test('no se duplica al volver a dibujar',()=>withSystem(async h=>{
  await h.nav('usuarios');await h.click('#usr-nuevo');
  const label=[...document.querySelectorAll('label')].find(l=>l.textContent.trim()==='Rol');
  assert.equal(label.querySelectorAll('.ayuda-tip').length,1);
},seed));
