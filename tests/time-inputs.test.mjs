import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

test('las horas escritas de corrido se completan con ":" y una hora inválida no se guarda en el flete',()=>withSystem(async h=>{
 await h.nav('transporte');
 await h.click([...document.querySelectorAll('.tab-btn')].find(b=>b.textContent.includes('Fletes a empresas')));
 await h.click([...document.querySelectorAll('#content button')].find(b=>b.textContent.includes('Nuevo flete')));
 h.enter('.t-i','0600');assert.equal(h.raw('.t-i'),'06:00');
 h.enter('.t-l','1430');assert.equal(h.raw('.t-l'),'14:30');
 h.enter('.t-l','2575');assert.equal(h.raw('.t-l'),'25:75');
 h.$('#fl-det').value='Flete QA';
 await h.click('#fl-ok');
 assert.equal(h.commits.length,0);
 assert.match(document.getElementById('toast-wrap').textContent,/horarios de los tramos/);
},data=>{data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];}));
