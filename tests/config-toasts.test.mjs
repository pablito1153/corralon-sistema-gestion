import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

const avisos=()=>[...document.querySelectorAll('#toast-wrap > *')].map(e=>e.textContent).join(' | ');
test('agregar y quitar un medio de pago o una zona avisa que se guardó',()=>withSystem(async h=>{
 await h.nav('configuracion');
 document.getElementById('cfg-medio-nuevo').value='Medio QA';await h.click('#cfg-medio-add');assert.match(avisos(),/Medio de pago agregado/);
 await h.click(document.querySelector('.cfg-medio-del[data-m="Medio QA"]'));assert.match(avisos(),/Medio de pago quitado/);
 document.getElementById('cfg-zona-nombre').value='Zona QA';await h.click('#cfg-zona-add');assert.match(avisos(),/Zona agregada/);
 await h.click(document.querySelector('.cfg-zona-del'));assert.match(avisos(),/Zona quitada/);
},data=>{data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];}));
