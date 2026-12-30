import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

function seed(data,{estado='pendiente',tipo='reparto'}={}){
 data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 data.tables.clientes=[{id:'cliente',nombre:'Cliente reparto'}];
 data.tables.zonas_entrega=[{id:'z1',nombre:'Barrio uno',rural:false,flete_fijo:0,km_default:0},{id:'z2',nombre:'Barrio dos',rural:false,flete_fijo:0,km_default:0}];
 data.tables.entregas=[{id:'entrega-qa',cliente_id:'cliente',sucursal:'qa',zona_id:'z1',direccion:'asdap, papaspda',localidad:'',telefono:'123123',fecha_prevista:'141120-02-22',estado,
  historial:[{estado,fecha:'19/10/2026',usuario:'Carga original'}],metadata:{tipo}}];
}
// Lo que retira el cliente está en Despacho en mostrador; lo entregado otro día, en el archivo.
const open=async h=>{const e=h.data.tables.entregas[0],mod=e.metadata?.tipo==='inmediata'?'mostrador':'entregas';await h.nav(mod);
 if(e.estado==='entregado')await h.click(mod==='mostrador'?'[data-mtab="archivo"]':'[data-rtab="archivo"]');
 await h.click('.entrega-detalle[data-id="entrega-qa"]');};
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const dmy=d=>String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+'/'+d.getFullYear();

test('Despacho corrige dirección, zona y una fecha mal cargada; queda en el historial',()=>withSystem(async h=>{
 await open(h);await h.click('#entrega-corregir');
 const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);
 h.$('#entrega-edit-direccion').value='Calle 1 nº 200';h.$('#entrega-edit-telefono').value='3511234567';h.$('#entrega-edit-zona').value='z2';
 h.$('#entrega-edit-fecha').value=tomorrow.getDate()+'/'+(tomorrow.getMonth()+1);
 await h.click('#entrega-edit-guardar');
 const row=h.data.tables.entregas[0],log=row.historial.at(-1);
 assert.equal(row.fecha_prevista,iso(tomorrow));assert.equal(row.direccion,'Calle 1 nº 200');assert.equal(row.telefono,'3511234567');assert.equal(row.zona_id,'z2');
 assert.equal(row.estado,'pendiente');assert.equal(row.cliente_id,'cliente');assert.equal(row.sucursal,'qa');
 assert.match(log.detalle,/Datos corregidos/);assert.match(log.detalle,/141120-02-22 → /);assert.match(log.detalle,/Barrio uno → Barrio dos/);
 assert.deepEqual(Object.keys(h.commits.at(-1).changes),['entregas']);
 assert.match(h.$('#modal-body').textContent,new RegExp(dmy(tomorrow).replaceAll('/','\/')));
},seed));

test('una fecha inválida o sin dirección no se guarda y muestra el motivo',()=>withSystem(async h=>{
 await open(h);await h.click('#entrega-corregir');const writes=h.commits.length;
 h.$('#entrega-edit-fecha').value='31/02';await h.click('#entrega-edit-guardar');
 assert.match(h.$('#entrega-edit-error').textContent,/fecha prevista no es válida/);
 h.$('#entrega-edit-fecha').value='20/12/2027';h.$('#entrega-edit-direccion').value='  ';await h.click('#entrega-edit-guardar');
 assert.match(h.$('#entrega-edit-error').textContent,/dirección/);
 assert.equal(h.commits.length,writes);assert.equal(h.data.tables.entregas[0].fecha_prevista,'141120-02-22');
},seed));

test('una entrega ya entregada no se puede corregir y una de mostrador solo edita la fecha',async()=>{
 await withSystem(async h=>{await open(h);assert.equal(document.getElementById('entrega-corregir'),null);},data=>seed(data,{estado:'entregado'}));
 await withSystem(async h=>{
  await open(h);await h.click('#entrega-corregir');assert.equal(document.getElementById('entrega-edit-direccion'),null);
  h.$('#entrega-edit-fecha').value='20/12/2027';await h.click('#entrega-edit-guardar');
  assert.equal(h.data.tables.entregas[0].fecha_prevista,'2027-12-20');assert.equal(h.data.tables.entregas[0].direccion,'asdap, papaspda');
 },data=>seed(data,{tipo:'inmediata'}));
});

test('la X cierra el modal; un clic afuera no lo cierra (para no perder lo cargado)',()=>withSystem(async h=>{
 const overlay=()=>document.getElementById('modal-overlay').classList.contains('open');
 await open(h);assert.equal(overlay(),true);
 await h.click('#modal-close');assert.equal(overlay(),false);
 await h.click('.entrega-detalle[data-id="entrega-qa"]');assert.equal(overlay(),true);
 document.getElementById('modal-overlay').dispatchEvent(new window.MouseEvent('click',{bubbles:true}));assert.equal(overlay(),true);
 assert.ok(document.getElementById('modal-box').classList.contains('modal-nudge'),'avisa que sigue abierto');
 document.getElementById('modal-body').dispatchEvent(new window.MouseEvent('click',{bubbles:true}));assert.equal(overlay(),true,'un clic dentro del modal no lo cierra');
},seed));

test('con datos cargados, cerrar con la X o con Cancelar pide confirmación y no pierde lo escrito',()=>withSystem(async h=>{
 const overlay=()=>document.getElementById('modal-overlay').classList.contains('open');
 const preguntas=[];
 await open(h);await h.click('#entrega-corregir');
 // Sin cambios, la X cierra directo.
 await h.click('#modal-close');assert.equal(overlay(),false);
 await open(h);await h.click('#entrega-corregir');
 h.enter('#entrega-edit-direccion','Calle nueva 123');
 globalThis.confirm=msg=>{preguntas.push(msg);return false;};
 await h.click('#modal-close');await new Promise(r=>setTimeout(r,0));
 assert.equal(overlay(),true);assert.equal(h.raw('#entrega-edit-direccion'),'Calle nueva 123');assert.match(preguntas[0],/datos cargados sin guardar/);
 const cancelar=[...document.querySelectorAll('#modal-foot button')].find(b=>b.textContent.trim()==='Cancelar');
 cancelar.dispatchEvent(new window.MouseEvent('click',{bubbles:true}));await new Promise(r=>setTimeout(r,0));
 assert.equal(overlay(),true);assert.equal(preguntas.length,2);
 globalThis.confirm=()=>true;
 await h.click('#modal-close');await new Promise(r=>setTimeout(r,0));assert.equal(overlay(),false);
 assert.equal(h.data.tables.entregas[0].direccion,'asdap, papaspda');
},seed));

