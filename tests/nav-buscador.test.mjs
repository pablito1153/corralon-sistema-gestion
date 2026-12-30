import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// Buscador de módulos del menú lateral (16/12): filtra por nombre y sinónimos, Enter abre, Escape limpia, respeta permisos.
const visibles=()=>[...document.querySelectorAll('#nav-list .nav-item:not(.nav-oculto):not(.hidden-role)')].map(e=>e.dataset.nav);
const tecla=(el,key)=>el.dispatchEvent(new window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
const escribir=(q,v)=>{q.value=v;q.dispatchEvent(new window.Event('input',{bubbles:true}));};

test('filtra por nombre sin tildes y por sinónimos; Enter abre el primero y limpia la búsqueda',()=>withSystem(async h=>{
  const q=h.$('#nav-buscar');assert.ok(q,'el buscador está debajo del logo');
  assert.ok(q.closest('#sidebar').querySelector('.brand').compareDocumentPosition(q)&window.Node.DOCUMENT_POSITION_FOLLOWING);
  escribir(q,'estadistica');assert.deepEqual(visibles(),['estadisticas']);
  escribir(q,'factura');assert.deepEqual(visibles(),['comprobantes']);
  escribir(q,'caja');assert.deepEqual(visibles().slice(0,2),['caja','cajadiaria']);
  assert.equal(document.querySelector('#nav-list .nav-sugerido').dataset.nav,'caja','el primero queda marcado');
  tecla(q,'ArrowDown');assert.equal(document.querySelector('#nav-list .nav-sugerido').dataset.nav,'cajadiaria');
  tecla(q,'Enter');await new Promise(r=>setTimeout(r,30));
  assert.equal(document.querySelector('#nav-list .nav-item.active').dataset.nav,'cajadiaria','Enter abre el módulo marcado');
  assert.equal(h.$('#nav-buscar').value,'','al navegar se limpia');assert.equal(document.querySelectorAll('#nav-list .nav-oculto').length,0,'y vuelve el menú completo');
},()=>{}));

test('sin coincidencias avisa; Escape limpia; los módulos sin permiso no aparecen aunque coincidan',()=>withSystem(async h=>{
  const q=h.$('#nav-buscar');
  escribir(q,'zzzz');assert.deepEqual(visibles(),[]);assert.match(h.$('#nav-vacio').textContent,/Ningún módulo coincide con «zzzz»/);
  tecla(q,'Escape');assert.equal(q.value,'');assert.equal(document.getElementById('nav-vacio'),null);
  escribir(q,'usuarios');assert.deepEqual(visibles(),[],'un vendedor no ve Usuarios y permisos');
},d=>{d.profiles[0].rol_id='vendedor';}));
