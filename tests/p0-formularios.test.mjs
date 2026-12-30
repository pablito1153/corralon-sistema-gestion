import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// Auditoría 22/11 (B4): costo negativo, fondo de caja negativo y flete con peso negativo llegaban al servidor
// (o se guardaban). Ahora se frenan en el formulario, con el campo marcado, sin cerrar ni perder lo cargado.
const tick=()=>new Promise(r=>setTimeout(r,0));
const hoy=new Date().toISOString().slice(0,10);
const base=data=>{
 data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 data.tables.cajas=[];
};

test('B4 artículo: costo, peso o mínimo negativos no se guardan y el formulario conserva lo cargado',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('#inv-nuevo');
 h.$('#ar-cod').value='QA-1';h.$('#ar-nom').value='Artículo QA';h.$('#ar-cat').value='Materiales';
 for(const [campo,valor,patron] of [['#ar-costo','-500',/costo.*(mayor|negativ)|(mayor|negativ).*costo/i],['#ar-peso','-3',/peso/i],['#ar-min','-3',/mínimo/i]]){
  const anterior=h.$(campo).value;
  h.$(campo).value=valor;await h.click('#ar-ok');await tick();
  assert.equal(h.data.tables.productos.length,0,campo+' '+valor+' no se guarda');
  assert.equal(h.commits.length,0);
  assert.ok(document.getElementById('ar-ok'),'el formulario sigue abierto');
  assert.match(document.getElementById('form-error').textContent,patron);
  assert.equal(h.$(campo).getAttribute('aria-invalid'),'true');
  assert.equal(h.$('#ar-nom').value,'Artículo QA','conserva lo cargado');
  h.$(campo).value=anterior||'0';
 }
 h.$('#ar-costo').value='1000';await h.click('#ar-ok');await tick();await tick();
 assert.equal(h.data.tables.productos.length,1,'con valores válidos sí se guarda');
},base));

test('B4 apertura de turno: un fondo negativo o excesivo no abre la caja',()=>withSystem(async h=>{
 await h.nav('cajadiaria');
 await h.click([...document.querySelectorAll('#content button')].find(b=>b.textContent.trim()==='Abrir turno'));
 for(const [valor,patron] of [['-500',/negativ/],['60000000',/superar/]]){
  h.$('#cd-open-monto').value=valor;await h.click('#cd-open-confirmar');await tick();
  assert.equal(h.commits.length,0,valor);
  assert.ok(document.getElementById('cd-open-confirmar'),'el formulario sigue abierto');
  assert.match(document.getElementById('form-error').textContent,patron);
 }
 h.$('#cd-open-monto').value='10000';await h.click('#cd-open-confirmar');await tick();await tick();
 assert.equal(h.data.tables.cajas.length,1);
},base));

test('B4 flete: peso neto, tarifa o tara negativos no se guardan',()=>withSystem(async h=>{
 await h.nav('transporte');
 await h.click([...document.querySelectorAll('.tab-btn')].find(b=>b.textContent.includes('Fletes a empresas')));
 await h.click([...document.querySelectorAll('#content button')].find(b=>b.textContent.includes('Nuevo flete')));
 h.$('#fl-det').value='Flete QA';
 h.$('#fl-chofer').innerHTML='<option value="c1">Chofer</option>';h.$('#fl-chofer').value='c1';
 h.$('#fl-veh').innerHTML='<option value="v1">Camión</option>';h.$('#fl-veh').value='v1';
 for(const [campo,valor,patron] of [['#fl-neto','-50',/neto/i],['#fl-tarifa','-1000',/tarifa/i],['#fl-tara','-1',/tara/i]]){
  h.$(campo).value=valor;await h.click('#fl-ok');await tick();
  assert.equal(h.commits.length,0,campo);
  assert.ok(document.getElementById('fl-ok'),'el formulario sigue abierto');
  assert.match(document.getElementById('form-error').textContent,patron);
  h.$(campo).value='0';
 }
},base));
