import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

function seed(data){
 const t=data.tables;
 t.categorias=[{nombre:'Materiales'}];
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 t.clientes=[{id:'cliente',nombre:'Cliente QA',limite_credito:0}];
 t.proveedores=[{id:'prov',nombre:'TOBA',activo:true}];
 t.productos=[
  {codigo:'QA',nombre:'Material QA',categoria:'Materiales',unidad:'Unidad',costo:10000,estado:'activo',por_encargo:true},
  {codigo:'PED',nombre:'Material por pedido',categoria:'Materiales',unidad:'Unidad',costo:5000,estado:'activo',por_encargo:true}
 ];
 t.stock_sucursal=t.productos.map(p=>({id:JSON.stringify([p.codigo,'qa']),producto_codigo:p.codigo,sucursal:'qa',cantidad:p.codigo==='QA'?20:0}));
 t.producto_proveedores=[{id:'rel',producto_codigo:'PED',proveedor_id:'prov',costo:5000,principal:true}];
 t.listas_precios=[{id:'pos',nombre:'Mostrador',margen_pct:20,overrides:{}},{id:'pedidos',nombre:'Pedidos',margen_pct:50,overrides:{}},{id:'toba',nombre:'TOBA',overrides:{QA:19000}}];
}
async function edit(h,code='QA'){
 await h.nav('inventario');await h.click('.inv-ver[data-codigo="'+code+'"]');
 await h.click([...document.querySelectorAll('.modal button')].find(e=>e.textContent.includes('Editar artículo')));
}
const list=(h,id='pos')=>h.data.tables.listas_precios.find(l=>l.id===id);
async function manual(h,value,id='pos'){
 await h.change('#ar-precio-modo-'+id,'manual');h.enter('#ar-precio-'+id,value);
}
async function scan(h,id,value){
 h.enter(id,value);await new Promise(r=>setTimeout(r,5));
 const e=h.$(id);await e.onkeydown.call(e,{target:e,key:'Enter',preventDefault(){}});
}
test('alta manual conserva centavos, formato y precio efectivo en mostrador después de recargar',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('#inv-nuevo');
 h.$('#ar-cod').value='NUEVO';h.$('#ar-nom').value='Nuevo material';h.$('#ar-cat').value='Materiales';
 h.enter('#ar-costo','10000');assert.match(h.$('#ar-precio-aviso-pos').textContent,/Automático: \$\s?12\.000/);
 assert.equal(h.raw('#ar-precio-pos'),'');
 h.enter('#ar-precio-pos','12.345,67');assert.equal(h.raw('#ar-precio-pos'),'12.345,67');
 await h.click('#ar-ok');assert.equal(list(h).overrides.NUEVO,12345.67);
 assert.equal(list(h,'pedidos').overrides.NUEVO,undefined);
 const change=h.data.tables.historial_precios[0].metadata.detalles[0].cambios.find(c=>c.listaId==='pos');
 assert.equal(change.precioNuevo,12345.67);
 await h.reload();await edit(h,'NUEVO');assert.equal(h.$('#ar-precio-modo-pos').value,'manual');
 assert.equal(h.$('#ar-precio-pos').readOnly,false);assert.equal(h.raw('#ar-precio-pos'),'12.345,67');
 await h.close();await h.nav('pos');await scan(h,'#pos-search','NUEVO');
 await h.change('#pos-cliente','cliente');await h.click('#pos-presupuesto');
 assert.equal(h.data.tables.presupuesto_items[0].precio,12345.67);
},seed));
test('edición manual persiste al cambiar costo y margen, y volver a automático elimina la excepción con historial',()=>withSystem(async h=>{
 await edit(h);assert.equal(h.$('#ar-precio-panel-pos').style.display,'');
 assert.equal(h.$('#ar-precio-panel-pedidos').style.display,'none');
 await manual(h,'13.777,25');await h.click('#ar-ok');
 assert.equal(list(h).overrides.QA,13777.25);
 assert.equal(h.data.tables.historial_precios[0].metadata.detalles[0].cambios.find(c=>c.listaId==='pos').precioAnterior,12000);
 await h.reload();await edit(h);h.enter('#ar-costo','20000');
 assert.equal(h.$('#ar-precio-pos').value,'13777.25');await h.click('#ar-ok');
 await h.nav('configuracion');h.$('#lp-pos').value='30';h.$('#lp-ped').value='60';await h.click('#lp-guardar');
 await edit(h);assert.equal(h.$('#ar-precio-pos').value,'13777.25');
 await h.change('#ar-precio-modo-pos','auto');
 assert.equal(h.$('#ar-precio-pos').value,'26000');assert.equal(h.$('#ar-precio-pos').readOnly,true);
 await h.click('#ar-ok');assert.equal(list(h).overrides.QA,undefined);
 const events=h.data.tables.historial_precios.flatMap(x=>x.metadata.detalles);
 assert.ok(events.some(e=>e.cambios.some(c=>c.listaId==='pos'&&c.precioAnterior===13777.25&&c.precioNuevo===26000)));
 assert.equal(list(h,'toba').overrides.QA,19000);
},seed));
test('precio de pedidos usa su lista y cambiar la condición conserva los importes de ambos canales',()=>withSystem(async h=>{
 await edit(h,'PED');assert.equal(h.$('#ar-precio-panel-pos').style.display,'none');
 assert.equal(h.$('#ar-precio-panel-pedidos').style.display,'');
 await manual(h,'8.999,50','pedidos');
 h.$('#ar-enc').checked=false;await h.$('#ar-enc').onchange();
 assert.equal(h.$('#ar-precio-panel-pos').style.display,'');
 h.$('#ar-enc').checked=true;await h.$('#ar-enc').onchange();
 assert.equal(Number(h.$('#ar-precio-pedidos').value),8999.5);
 await h.click('#ar-ok');assert.equal(list(h,'pedidos').overrides.PED,8999.5);
 assert.equal(list(h).overrides.PED,undefined);
 await h.reload();await h.nav('pedidos');await h.click('[data-pvtab="nuevo"]');
 await scan(h,'#pv-search','PED');assert.match(document.body.textContent,/8.999,50/);
},seed));
test('validación rechaza importes vacíos, cero o negativos sin escrituras y cancelar conserva el precio anterior',()=>withSystem(async h=>{
 await edit(h);await h.change('#ar-precio-modo-pos','manual');
 for(const value of ['','0','-10']){
  h.enter('#ar-precio-pos',value);await h.click('#ar-ok');
  assert.equal(h.commits.length,0);assert.ok(document.getElementById('ar-ok'));
 }
 h.enter('#ar-precio-pos','99.999');await h.close();assert.equal(h.commits.length,0);
 await edit(h);assert.equal(h.$('#ar-precio-modo-pos').value,'auto');
 assert.equal(h.$('#ar-precio-pos').value,'12000');
},seed));
test('precio manual y cambio de código se guardan juntos sin tocar otras listas ni productos',()=>withSystem(async h=>{
 await edit(h);await manual(h,'14.321,09');h.$('#ar-cod').value='NUEVO-COD';
 await h.click('#ar-ok');assert.equal(h.commits.length,1);
 assert.equal(h.commits[0].old_code,'QA');assert.equal(list(h).overrides['NUEVO-COD'],14321.09);
 assert.equal(list(h).overrides.QA,undefined);assert.equal(list(h).overrides.PED,undefined);
 assert.equal(list(h,'toba').overrides['NUEVO-COD'],19000);
 await h.reload();await edit(h,'NUEVO-COD');
 assert.equal(h.$('#ar-precio-pos').value,'14321.09');
 h.$('#ar-nom').value='Otro nombre';await h.click('#ar-ok');
 assert.equal(h.commits.at(-1).changes.listas_precios,undefined);
},seed));
test('gestionar artículos sin permiso de listas no permite cambiar precios manuales',()=>withSystem(async h=>{
 await edit(h);assert.equal(document.getElementById('ar-precio-modo-pos'),null);
 assert.match(h.$('#ar-precio-panel-pos').textContent,/13.000/);
 h.$('#ar-nom').value='Texto modificado';await h.click('#ar-ok');
 assert.equal(list(h).overrides.QA,13000);assert.equal(h.commits[0].changes.listas_precios,undefined);
},data=>{seed(data);const role=structuredClone(data.tables.roles.find(r=>r.id==='dueno'));role.id='qa_sin_listas';role.acciones=role.acciones.filter(a=>a!=='editarListas');data.tables.roles.push(role);data.profiles[0].rol_id=role.id;list({data}).overrides={QA:13000};}));
